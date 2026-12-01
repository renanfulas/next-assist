import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EscritaChamadoRespostaSchema, type SincronizarStatusRequest } from "@nexo/shared";
import { createApp } from "../src/app.js";

try {
  process.loadEnvFile("../../.env");
} catch (error) {
  if (error instanceof Error && "code" in error && error.code !== "ENOENT") throw error;
}

const connectionString = process.env.TICKETS_DATABASE_URL;
const schema = `test_status_${randomUUID().replaceAll("-", "")}`;
const serviceToken = "token-de-teste";
const headers = (key: string) => ({
  "Content-Type": "application/json",
  "X-Service-Token": serviceToken,
  "Idempotency-Key": key,
});

describe.skipIf(!connectionString)("sincronização M5 no PostgreSQL", () => {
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

  async function novoChamado() {
    const app = createApp({ pool, serviceToken });
    const result = await app.request("/chamados", {
      method: "POST",
      headers: headers(randomUUID()),
      body: JSON.stringify({
        tipo: "INC",
        donoId: "ana",
        titulo: "Teste de sincronização",
        descricao: "Teste de status",
        categoria: "Acesso",
        prioridade: "alta",
        afetados: "pessoa",
      }),
    });
    expect(result.status).toBe(201);
    return EscritaChamadoRespostaSchema.parse(await result.json()).chamado.numero;
  }

  function corpo(
    numeroChamado: string,
    conversaId: string,
    sequencia: number,
    statusDesejado: SincronizarStatusRequest["statusDesejado"],
  ): SincronizarStatusRequest {
    return { conversaId, numeroChamado, sequencia, statusDesejado };
  }

  function enviar(
    app: ReturnType<typeof createApp>,
    numero: string,
    dono: string,
    key: string,
    body: SincronizarStatusRequest,
  ) {
    return app.request(`/chamados/${numero}/transferir?dono=${dono}`, {
      method: "POST",
      headers: headers(key),
      body: JSON.stringify(body),
    });
  }

  it("exige token e chave antes de tocar no status", async () => {
    const numero = await novoChamado();
    const app = createApp({ pool, serviceToken });
    const body = corpo(numero, `conversa-${randomUUID()}`, 1, "aguardando_analista");
    const path = `/chamados/${numero}/transferir?dono=ana`;
    const semToken = await app.request(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
      body: JSON.stringify(body),
    });
    const semChave = await app.request(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Service-Token": serviceToken },
      body: JSON.stringify(body),
    });
    expect(semToken.status).toBe(401);
    expect(semChave.status).toBe(400);
    expect(
      (
        await pool.query<{ status: string }>("SELECT status FROM chamados WHERE numero=$1", [
          numero,
        ])
      ).rows[0]?.status,
    ).toBe("aberto");
  });

  it("entrega 2, depois 1 e repetição de 1 sem voltar o status", async () => {
    const numero = await novoChamado();
    const app = createApp({ pool, serviceToken });
    const conversa = `conversa-${randomUUID()}`;
    const key2 = randomUUID();
    const key1 = randomUUID();
    const seq2 = corpo(numero, conversa, 2, "em_andamento");
    const seq1 = corpo(numero, conversa, 1, "aguardando_analista");
    const aplicada = await enviar(app, numero, "ana", key2, seq2);
    const superada = await enviar(app, numero, "ana", key1, seq1);
    const repetida = await enviar(app, numero, "ana", key1, seq1);
    expect([aplicada.status, superada.status, repetida.status]).toEqual([200, 200, 200]);
    expect(EscritaChamadoRespostaSchema.parse(await aplicada.json()).recibo).toEqual({
      operacaoId: key2,
      resultado: "aplicada",
      numeroChamado: numero,
    });
    const recebida = EscritaChamadoRespostaSchema.parse(await superada.json());
    expect(recebida.recibo).toEqual({
      operacaoId: key1,
      resultado: "superada",
      numeroChamado: numero,
    });
    expect(EscritaChamadoRespostaSchema.parse(await repetida.json())).toEqual(recebida);
    const atual = await pool.query<{ status: string }>(
      "SELECT status FROM chamados WHERE numero=$1",
      [numero],
    );
    const vinculo = await pool.query<{ ultima_sequencia: number }>(
      "SELECT ultima_sequencia FROM sincronizacoes_status WHERE conversa_id=$1 AND numero=$2",
      [conversa, numero],
    );
    expect(atual.rows[0]?.status).toBe("em_andamento");
    expect(vinculo.rows[0]?.ultima_sequencia).toBe(2);
  });

  it("serializa chaves e sequências concorrentes em conexões distintas", async () => {
    const numero = await novoChamado();
    const app = createApp({ pool, serviceToken });
    const conversa = `conversa-${randomUUID()}`;
    const key = randomUUID();
    const seq1 = corpo(numero, conversa, 1, "aguardando_analista");
    const duplicate = () => enviar(app, numero, "ana", key, seq1);
    const [primeiro, segundo] = await Promise.all([duplicate(), duplicate()]);
    expect(EscritaChamadoRespostaSchema.parse(await primeiro.json())).toEqual(
      EscritaChamadoRespostaSchema.parse(await segundo.json()),
    );
    const count = await pool.query<{ total: number }>(
      "SELECT count(*)::int AS total FROM idempotencia WHERE chave=$1",
      [key],
    );
    expect(count.rows[0]?.total).toBe(1);
    const [um, dois] = await Promise.all([
      enviar(app, numero, "ana", randomUUID(), corpo(numero, conversa, 1, "aguardando_analista")),
      enviar(app, numero, "ana", randomUUID(), corpo(numero, conversa, 2, "em_andamento")),
    ]);
    expect([um.status, dois.status]).toEqual([200, 200]);
    expect(
      (
        await pool.query<{ status: string }>("SELECT status FROM chamados WHERE numero=$1", [
          numero,
        ])
      ).rows[0]?.status,
    ).toBe("em_andamento");
  });

  it("devolve 404 igual para outro dono e chamado inexistente", async () => {
    const numero = await novoChamado();
    const app = createApp({ pool, serviceToken });
    const key = randomUUID();
    const conversa = `conversa-${randomUUID()}`;
    const outro = await enviar(
      app,
      numero,
      "bruno",
      key,
      corpo(numero, conversa, 1, "aguardando_analista"),
    );
    const ausente = await enviar(
      app,
      "INC-inexistente",
      "bruno",
      randomUUID(),
      corpo("INC-inexistente", conversa, 1, "aguardando_analista"),
    );
    expect(outro.status).toBe(404);
    expect(await outro.json()).toEqual(await ausente.json());
    const idempotencia = await pool.query<{ total: number }>(
      "SELECT count(*)::int AS total FROM idempotencia WHERE chave=$1",
      [key],
    );
    expect(idempotencia.rows[0]?.total).toBe(0);
  });

  it("recusa corpo divergente e reutilização da chave com outro estado", async () => {
    const numero = await novoChamado();
    const app = createApp({ pool, serviceToken });
    const key = randomUUID();
    const conversa = `conversa-${randomUUID()}`;
    const original = corpo(numero, conversa, 1, "aguardando_analista");
    const mismatch = await enviar(app, numero, "ana", randomUUID(), {
      ...original,
      numeroChamado: "INC-outro",
    });
    expect(mismatch.status).toBe(400);
    expect((await enviar(app, numero, "ana", key, original)).status).toBe(200);
    expect(
      (
        await enviar(app, numero, "ana", key, {
          ...original,
          sequencia: 2,
          statusDesejado: "em_andamento",
        })
      ).status,
    ).toBe(409);
  });

  it("mantém a conversa local capaz de repetir após falha configurada", async () => {
    const numero = await novoChamado();
    const key = randomUUID();
    const body = corpo(numero, `conversa-${randomUUID()}`, 1, "aguardando_analista");
    const failing = createApp({ pool, serviceToken, failSyncStatus: true });
    expect((await enviar(failing, numero, "ana", key, body)).status).toBe(503);
    expect(
      (
        await pool.query<{ status: string }>("SELECT status FROM chamados WHERE numero=$1", [
          numero,
        ])
      ).rows[0]?.status,
    ).toBe("aberto");
    const app = createApp({ pool, serviceToken });
    const retry = await enviar(app, numero, "ana", key, body);
    expect(retry.status).toBe(200);
    expect(EscritaChamadoRespostaSchema.parse(await retry.json()).recibo.resultado).toBe(
      "aplicada",
    );
  });

  it("recupera o recibo após perder a resposta depois do commit", async () => {
    const numero = await novoChamado();
    const key = randomUUID();
    const body = corpo(numero, `conversa-${randomUUID()}`, 1, "aguardando_analista");
    let descartar = true;
    const app = createApp({
      pool,
      serviceToken,
      afterSyncCommit: async () => {
        if (descartar) {
          descartar = false;
          throw new Error("resposta perdida");
        }
      },
    });
    expect((await enviar(app, numero, "ana", key, body)).status).toBe(503);
    const retry = await enviar(app, numero, "ana", key, body);
    expect(retry.status).toBe(200);
    expect(EscritaChamadoRespostaSchema.parse(await retry.json()).recibo).toEqual({
      operacaoId: key,
      resultado: "aplicada",
      numeroChamado: numero,
    });
    expect(
      (
        await pool.query<{ ultima_sequencia: number }>(
          "SELECT ultima_sequencia FROM sincronizacoes_status WHERE conversa_id=$1 AND numero=$2",
          [body.conversaId, numero],
        )
      ).rows[0]?.ultima_sequencia,
    ).toBe(1);
  });
});
