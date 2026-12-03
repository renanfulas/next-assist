import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ChamadoRespostaSchema,
  EscritaChamadoRespostaSchema,
  ListaChamadosSchema,
} from "@nexo/shared";
import { createApp } from "../src/app.js";
import { seedChamados } from "../src/seed.js";

try {
  process.loadEnvFile("../../.env");
} catch (error) {
  if (error instanceof Error && "code" in error && error.code !== "ENOENT") throw error;
}

const connectionString = process.env.TICKETS_DATABASE_URL;
const schema = `test_tickets_${randomUUID().replaceAll("-", "")}`;
const serviceToken = "token-de-teste";
const request = {
  tipo: "INC",
  donoId: "bruno",
  titulo: "VPN erro 809",
  descricao: "VPN falha no Windows 11",
  categoria: "Rede e VPN",
  prioridade: "media",
  afetados: "pessoa",
};

const headers = (key: string) => ({
  "Content-Type": "application/json",
  "X-Service-Token": serviceToken,
  "Idempotency-Key": key,
});

describe.skipIf(!connectionString)("chamados em PostgreSQL real", () => {
  let admin: pg.Pool;
  let pool: pg.Pool;

  beforeAll(async () => {
    admin = new pg.Pool({ connectionString, max: 2 });
    await admin.query(`CREATE SCHEMA ${schema}`);
    pool = new pg.Pool({ connectionString, options: `-c search_path=${schema}`, max: 6 });
    await pool.query(await readFile("migrations/001-inicial.sql", "utf8"));
    await pool.query(await readFile("migrations/002-criacao.sql", "utf8"));
  });

  afterAll(async () => {
    await pool?.end();
    if (admin) {
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    }
  });

  it("exige token de serviço e chave UUID para escrever", async () => {
    const app = createApp({ pool, serviceToken });
    const ready = await app.request("/pronto");
    expect(ready.status).toBe(200);
    const noToken = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify(request),
      headers: { "Idempotency-Key": randomUUID() },
    });
    expect(noToken.status).toBe(401);
    const noKey = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify(request),
      headers: { "X-Service-Token": serviceToken },
    });
    expect(noKey.status).toBe(400);
  });

  it("cria, lê pelo dono e esconde chamado de outro dono como inexistente", async () => {
    const app = createApp({ pool, serviceToken });
    const response = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify(request),
      headers: headers(randomUUID()),
    });
    expect(response.status).toBe(201);
    const created = EscritaChamadoRespostaSchema.parse(await response.json());
    expect(created.recibo.numeroChamado).toBe(created.chamado.numero);
    const own = await app.request(`/chamados/${created.chamado.numero}?dono=bruno`, {
      headers: { "X-Service-Token": serviceToken },
    });
    expect(ChamadoRespostaSchema.parse(await own.json()).chamado.numero).toBe(
      created.chamado.numero,
    );
    const foreign = await app.request(`/chamados/${created.chamado.numero}?dono=ana`, {
      headers: { "X-Service-Token": serviceToken },
    });
    const missing = await app.request("/chamados/INC-inexistente?dono=ana", {
      headers: { "X-Service-Token": serviceToken },
    });
    expect(foreign.status).toBe(404);
    expect(await foreign.json()).toEqual(await missing.json());
    const list = await app.request("/chamados?dono=ana", {
      headers: { "X-Service-Token": serviceToken },
    });
    expect(ListaChamadosSchema.parse(await list.json()).chamados).toEqual([]);
  });

  it("recupera o mesmo recibo após uma resposta perdida depois do commit", async () => {
    let drop = true;
    const app = createApp({
      pool,
      serviceToken,
      afterCreateCommit: async () => {
        if (drop) {
          drop = false;
          throw new Error("resposta perdida no teste");
        }
      },
    });
    const key = randomUUID();
    const first = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify(request),
      headers: headers(key),
    });
    expect(first.status).toBe(503);
    const replay = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify(request),
      headers: headers(key),
    });
    expect(replay.status).toBe(200);
    const recovered = EscritaChamadoRespostaSchema.parse(await replay.json());
    expect(recovered.recibo.operacaoId).toBe(key);
    const repeatedAgain = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify(request),
      headers: headers(key),
    });
    expect(repeatedAgain.status).toBe(200);
    expect(EscritaChamadoRespostaSchema.parse(await repeatedAgain.json())).toEqual(recovered);
    const count = await pool.query<{ total: string }>(
      "SELECT count(*)::text AS total FROM chamados WHERE numero = $1",
      [recovered.chamado.numero],
    );
    expect(count.rows[0]?.total).toBe("1");
  });

  it("recusa a mesma chave com outro conteúdo ou outro dono", async () => {
    const app = createApp({ pool, serviceToken });
    const key = randomUUID();
    const first = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify(request),
      headers: headers(key),
    });
    expect(first.status).toBe(201);
    const changed = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify({ ...request, titulo: "Outro problema" }),
      headers: headers(key),
    });
    const otherOwner = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify({ ...request, donoId: "ana" }),
      headers: headers(key),
    });
    expect(changed.status).toBe(409);
    expect(otherOwner.status).toBe(409);
  });

  it("serializa duas conexões com a mesma chave em uma única criação", async () => {
    const app = createApp({ pool, serviceToken });
    const key = randomUUID();
    const send = () =>
      app.request("/chamados", {
        method: "POST",
        body: JSON.stringify(request),
        headers: headers(key),
      });
    const [first, second] = await Promise.all([send(), send()]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    const one = EscritaChamadoRespostaSchema.parse(await first.json());
    const two = EscritaChamadoRespostaSchema.parse(await second.json());
    expect(one).toEqual(two);
    const count = await pool.query<{ total: string }>(
      "SELECT count(*)::text AS total FROM idempotencia WHERE chave = $1",
      [key],
    );
    expect(count.rows[0]?.total).toBe("1");
  });

  it("atualiza uma vez e devolve o mesmo recibo na repetição", async () => {
    const app = createApp({ pool, serviceToken });
    const creation = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify(request),
      headers: headers(randomUUID()),
    });
    const created = EscritaChamadoRespostaSchema.parse(await creation.json());
    const key = randomUUID();
    const path = `/chamados/${created.chamado.numero}?dono=bruno`;
    const send = () =>
      app.request(path, {
        method: "PATCH",
        body: JSON.stringify({ texto: "VPN segue indisponível após reinício" }),
        headers: headers(key),
      });
    const first = await send();
    const replay = await send();
    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    const updated = EscritaChamadoRespostaSchema.parse(await first.json());
    expect(updated.recibo).toEqual({
      operacaoId: key,
      resultado: "aplicada",
      numeroChamado: created.chamado.numero,
    });
    expect(EscritaChamadoRespostaSchema.parse(await replay.json())).toEqual(updated);
    const count = await pool.query<{ total: string }>(
      "SELECT count(*)::text AS total FROM atualizacoes WHERE numero = $1",
      [created.chamado.numero],
    );
    expect(count.rows[0]?.total).toBe("1");
  });

  it("reverte a atualização inteira se gravar o histórico falhar", async () => {
    const app = createApp({ pool, serviceToken });
    const creation = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify(request),
      headers: headers(randomUUID()),
    });
    const created = EscritaChamadoRespostaSchema.parse(await creation.json());
    const before = await pool.query<{ atualizado_em: Date }>(
      "SELECT atualizado_em FROM chamados WHERE numero=$1",
      [created.chamado.numero],
    );
    const key = randomUUID();
    await pool.query(
      "ALTER TABLE atualizacoes ADD CONSTRAINT falha_controlada_no_historico CHECK (texto <> 'falha controlada')",
    );

    let response: Response;
    try {
      response = await app.request(`/chamados/${created.chamado.numero}?dono=bruno`, {
        method: "PATCH",
        body: JSON.stringify({ texto: "falha controlada" }),
        headers: headers(key),
      });
    } finally {
      await pool.query("ALTER TABLE atualizacoes DROP CONSTRAINT falha_controlada_no_historico");
    }

    expect(response.status).toBe(503);
    const after = await pool.query<{ atualizado_em: Date }>(
      "SELECT atualizado_em FROM chamados WHERE numero=$1",
      [created.chamado.numero],
    );
    expect(after.rows[0]?.atualizado_em.getTime()).toBe(before.rows[0]?.atualizado_em.getTime());
    expect(
      (
        await pool.query(
          "SELECT 1 FROM atualizacoes WHERE numero=$1 AND texto='falha controlada'",
          [created.chamado.numero],
        )
      ).rowCount,
    ).toBe(0);
    expect((await pool.query("SELECT 1 FROM idempotencia WHERE chave=$1", [key])).rowCount).toBe(0);
  });

  it("retorna 404 para outro dono e 409 para chave reutilizada com outro conteúdo", async () => {
    const app = createApp({ pool, serviceToken });
    const creation = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify(request),
      headers: headers(randomUUID()),
    });
    const created = EscritaChamadoRespostaSchema.parse(await creation.json());
    const key = randomUUID();
    const foreign = await app.request(`/chamados/${created.chamado.numero}?dono=ana`, {
      method: "PATCH",
      body: JSON.stringify({ texto: "nota" }),
      headers: headers(key),
    });
    const missing = await app.request("/chamados/INC-inexistente?dono=ana", {
      method: "PATCH",
      body: JSON.stringify({ texto: "nota" }),
      headers: headers(randomUUID()),
    });
    expect(foreign.status).toBe(404);
    expect(await foreign.json()).toEqual(await missing.json());

    const path = `/chamados/${created.chamado.numero}?dono=bruno`;
    const first = await app.request(path, {
      method: "PATCH",
      body: JSON.stringify({ texto: "primeira nota" }),
      headers: headers(key),
    });
    expect(first.status).toBe(200);
    const changed = await app.request(path, {
      method: "PATCH",
      body: JSON.stringify({ texto: "outra nota" }),
      headers: headers(key),
    });
    const otherOwner = await app.request(`/chamados/${created.chamado.numero}?dono=ana`, {
      method: "PATCH",
      body: JSON.stringify({ texto: "primeira nota" }),
      headers: headers(key),
    });
    expect(changed.status).toBe(409);
    expect(otherOwner.status).toBe(404);
  });

  it("serializa duas atualizações concorrentes com a mesma chave", async () => {
    const app = createApp({ pool, serviceToken });
    const creation = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify(request),
      headers: headers(randomUUID()),
    });
    const created = EscritaChamadoRespostaSchema.parse(await creation.json());
    const key = randomUUID();
    const send = () =>
      app.request(`/chamados/${created.chamado.numero}?dono=bruno`, {
        method: "PATCH",
        body: JSON.stringify({ texto: "complemento simultâneo" }),
        headers: headers(key),
      });
    const [first, second] = await Promise.all([send(), send()]);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(EscritaChamadoRespostaSchema.parse(await first.json())).toEqual(
      EscritaChamadoRespostaSchema.parse(await second.json()),
    );
    const count = await pool.query<{ total: string }>(
      "SELECT count(*)::text AS total FROM atualizacoes WHERE numero = $1",
      [created.chamado.numero],
    );
    expect(count.rows[0]?.total).toBe("1");
  });

  it("reancora o seed de Bruno em datas relativas sem abrir VPN", async () => {
    await seedChamados(pool);
    const first = await pool.query<{ aberto_em: Date }>(
      "SELECT aberto_em FROM chamados WHERE numero = 'INC-20290'",
    );
    await seedChamados(pool);
    const second = await pool.query<{ aberto_em: Date }>(
      "SELECT aberto_em FROM chamados WHERE numero = 'INC-20290'",
    );
    expect(second.rows[0]?.aberto_em.getTime()).toBeGreaterThanOrEqual(
      first.rows[0]?.aberto_em.getTime() ?? 0,
    );
    const app = createApp({ pool, serviceToken });
    const list = await app.request("/chamados?dono=bruno", {
      headers: { "X-Service-Token": serviceToken },
    });
    const chamados = ListaChamadosSchema.parse(await list.json()).chamados;
    expect(
      chamados.some((ticket) => ticket.numero === "INC-20290" && ticket.status === "resolvido"),
    ).toBe(true);
    expect(
      chamados.filter((ticket) => ticket.numero === "INC-20290" && ticket.titulo.includes("VPN")),
    ).toEqual([]);
  });

  it("separa os três chamados de Ana e mantém o prazo vencido relativo", async () => {
    await seedChamados(pool);
    const app = createApp({ pool, serviceToken });
    const own = await app.request("/chamados?dono=ana", {
      headers: { "X-Service-Token": serviceToken },
    });
    expect(own.status).toBe(200);
    const chamados = ListaChamadosSchema.parse(await own.json()).chamados;
    expect(chamados).toHaveLength(3);
    expect(chamados.some((ticket) => ticket.numero === "INC-20298")).toBe(true);
    expect(chamados.some((ticket) => ticket.numero === "REQ-10442")).toBe(true);
    const overdue = chamados.find((ticket) => ticket.titulo.includes("Notebook lento"));
    expect(["INC-20311", "INC-30311"]).toContain(overdue?.numero);
    expect(overdue?.status).toBe("aberto");
    expect(overdue?.titulo).toContain("Notebook lento");
    expect(new Date(overdue?.prazoRespostaEm ?? "").getTime()).toBeLessThan(Date.now());
    expect(new Date(overdue?.atualizadoEm ?? "").getTime()).toBeLessThan(
      new Date(overdue?.prazoRespostaEm ?? "").getTime(),
    );
    const foreign = await app.request(`/chamados/${overdue?.numero}?dono=bruno`, {
      headers: { "X-Service-Token": serviceToken },
    });
    expect(foreign.status).toBe(404);
    const brunoList = await app.request("/chamados?dono=bruno", {
      headers: { "X-Service-Token": serviceToken },
    });
    expect(
      ListaChamadosSchema.parse(await brunoList.json()).chamados.some(
        (ticket) => ticket.numero === overdue?.numero,
      ),
    ).toBe(false);
    const created = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify(request),
      headers: headers(randomUUID()),
    });
    expect(created.status).toBe(201);
    expect(EscritaChamadoRespostaSchema.parse(await created.json()).chamado.numero).not.toBe(
      overdue?.numero,
    );
  });

  it("simula falha apenas nas leituras autenticadas sem alterar o banco", async () => {
    const app = createApp({ pool, serviceToken, failReads: true });
    const before = await pool.query<{ total: string }>(
      "SELECT count(*)::text AS total FROM chamados",
    );
    const list = await app.request("/chamados?dono=ana", {
      headers: { "X-Service-Token": serviceToken },
    });
    const detail = await app.request("/chamados/INC-20311?dono=ana", {
      headers: { "X-Service-Token": serviceToken },
    });
    expect(list.status).toBe(503);
    expect(detail.status).toBe(503);
    expect(await list.json()).toEqual({
      erro: { codigo: "BANCO_INDISPONIVEL", mensagem: "Consulta indisponível." },
    });
    const unauthorized = await app.request("/chamados?dono=ana");
    expect(unauthorized.status).toBe(401);
    const after = await pool.query<{ total: string }>(
      "SELECT count(*)::text AS total FROM chamados",
    );
    expect(after.rows[0]?.total).toBe(before.rows[0]?.total);
    const write = await app.request("/chamados", {
      method: "POST",
      body: JSON.stringify(request),
      headers: headers(randomUUID()),
    });
    expect(write.status).toBe(201);
  });

  it("não reassocia um INC já usado quando o seed roda em banco existente", async () => {
    await pool.query(
      "UPDATE chamados SET dono_id = 'bruno', titulo = 'Chamado anterior de Bruno' WHERE numero = 'INC-20311'",
    );
    await seedChamados(pool);
    const original = await pool.query<{ dono_id: string; titulo: string }>(
      "SELECT dono_id, titulo FROM chamados WHERE numero = 'INC-20311'",
    );
    expect(original.rows[0]).toEqual({ dono_id: "bruno", titulo: "Chamado anterior de Bruno" });
    const app = createApp({ pool, serviceToken });
    const list = await app.request("/chamados?dono=ana", {
      headers: { "X-Service-Token": serviceToken },
    });
    const chamados = ListaChamadosSchema.parse(await list.json()).chamados;
    expect(
      chamados.some(
        (ticket) => ticket.numero === "INC-30311" && ticket.titulo.includes("Notebook lento"),
      ),
    ).toBe(true);
    expect(chamados.some((ticket) => ticket.numero === "INC-20311")).toBe(false);
  });

  it("não sobrescreve conteúdo de outro dono no número reservado de Bruno", async () => {
    await pool.query(
      "UPDATE chamados SET dono_id='carla',titulo='Chamado particular de Carla' WHERE numero='INC-20290'",
    );
    await seedChamados(pool);
    const result = await pool.query<{ dono_id: string; titulo: string }>(
      "SELECT dono_id,titulo FROM chamados WHERE numero='INC-20290'",
    );
    expect(result.rows[0]).toEqual({ dono_id: "carla", titulo: "Chamado particular de Carla" });
  });
});
