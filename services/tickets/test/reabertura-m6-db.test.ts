import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EscritaChamadoRespostaSchema } from "@nexo/shared";
import { createApp } from "../src/app.js";
import { seedChamados } from "../src/seed.js";

try {
  process.loadEnvFile("../../.env");
} catch (error) {
  if (error instanceof Error && "code" in error && error.code !== "ENOENT") throw error;
}

const connectionString = process.env.TICKETS_DATABASE_URL;
const schema = `test_reabertura_${randomUUID().replaceAll("-", "")}`;
const serviceToken = "token-de-teste";
const headers = (key: string) => ({
  "Content-Type": "application/json",
  "X-Service-Token": serviceToken,
  "Idempotency-Key": key,
});

describe.skipIf(!connectionString)("reabertura M6 no PostgreSQL", () => {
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

  async function chamado(status: "resolvido" | "aberto", diasResolvido = 4): Promise<string> {
    const numero = `INC-M6-${randomUUID()}`;
    await pool.query(
      `INSERT INTO chamados(numero,tipo,dono_id,titulo,descricao,categoria,prioridade,afetados,status,aberto_em,atualizado_em,resolvido_em,prazo_resposta_em)
       VALUES($1,'INC','carla','SAP indisponível','Erro no relatório','Software','media','pessoa',$2,
              now()-interval '15 days',now()-($3::int * interval '1 day'),
              CASE WHEN $2='resolvido' THEN now()-($3::int * interval '1 day') ELSE NULL END,NULL)`,
      [numero, status, diasResolvido],
    );
    return numero;
  }

  function reabrir(numero: string, dono: string, key: string, motivo = "Problema no SAP voltou") {
    const app = createApp({ pool, serviceToken });
    return app.request(`/chamados/${numero}/reabrir?dono=${dono}`, {
      method: "POST",
      headers: headers(key),
      body: JSON.stringify({ motivo }),
    });
  }

  it("exige token, chave UUID e motivo válido", async () => {
    const numero = await chamado("resolvido");
    const app = createApp({ pool, serviceToken });
    const path = `/chamados/${numero}/reabrir?dono=carla`;
    expect(
      (
        await app.request(path, {
          method: "POST",
          headers: { "Idempotency-Key": randomUUID() },
          body: JSON.stringify({ motivo: "voltou" }),
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await app.request(path, {
          method: "POST",
          headers: { "X-Service-Token": serviceToken },
          body: JSON.stringify({ motivo: "voltou" }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await app.request(path, {
          method: "POST",
          headers: headers(randomUUID()),
          body: JSON.stringify({ motivo: "  " }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await pool.query<{ status: string }>("SELECT status FROM chamados WHERE numero=$1", [
          numero,
        ])
      ).rows[0]?.status,
    ).toBe("resolvido");
  });

  it("reabre em quatro dias, grava um motivo e repete o recibo após mudar o status", async () => {
    const numero = await chamado("resolvido");
    const key = randomUUID();
    const first = await reabrir(numero, "carla", key);
    const repeated = await reabrir(numero, "carla", key);
    expect([first.status, repeated.status]).toEqual([200, 200]);
    const resposta = EscritaChamadoRespostaSchema.parse(await first.json());
    expect(EscritaChamadoRespostaSchema.parse(await repeated.json())).toEqual(resposta);
    expect(resposta.recibo).toEqual({
      operacaoId: key,
      resultado: "aplicada",
      numeroChamado: numero,
    });
    expect(resposta.chamado).toMatchObject({
      donoId: "carla",
      status: "aberto",
      resolvidoEm: null,
    });
    const ticket = await pool.query<{ status: string; resolvido_em: Date | null }>(
      "SELECT status,resolvido_em FROM chamados WHERE numero=$1",
      [numero],
    );
    expect(ticket.rows[0]).toEqual({ status: "aberto", resolvido_em: null });
    const updates = await pool.query<{ total: number; texto: string }>(
      "SELECT count(*)::int AS total,max(texto) AS texto FROM atualizacoes WHERE numero=$1",
      [numero],
    );
    expect(updates.rows[0]).toEqual({ total: 1, texto: "Problema no SAP voltou" });
  });

  it("aceita próximo do limite e recusa depois de sete dias com erro claro", async () => {
    const dentro = await chamado("resolvido");
    const fora = await chamado("resolvido");
    await pool.query(
      "UPDATE chamados SET resolvido_em=now()-interval '6 days 23 hours 59 minutes' WHERE numero=$1",
      [dentro],
    );
    await pool.query(
      "UPDATE chamados SET resolvido_em=now()-interval '7 days 1 minute' WHERE numero=$1",
      [fora],
    );
    expect((await reabrir(dentro, "carla", randomUUID())).status).toBe(200);
    const recusada = await reabrir(fora, "carla", randomUUID());
    expect(recusada.status).toBe(409);
    expect(await recusada.json()).toMatchObject({ erro: { codigo: "PRAZO_REABERTURA_ENCERRADO" } });
    expect(
      (await pool.query<{ status: string }>("SELECT status FROM chamados WHERE numero=$1", [fora]))
        .rows[0]?.status,
    ).toBe("resolvido");
  });

  it("recusa aberto, resolução nula e data futura sem registrar recibo", async () => {
    const aberto = await chamado("aberto");
    const semData = await chamado("resolvido");
    const invalido = await chamado("resolvido");
    await pool.query("UPDATE chamados SET resolvido_em=NULL WHERE numero=$1", [semData]);
    await pool.query("UPDATE chamados SET resolvido_em=now()+interval '1 day' WHERE numero=$1", [
      invalido,
    ]);
    const key = randomUUID();
    const openResponse = await reabrir(aberto, "carla", key);
    const missingDateResponse = await reabrir(semData, "carla", randomUUID());
    const futureResponse = await reabrir(invalido, "carla", randomUUID());
    expect(await openResponse.json()).toMatchObject({ erro: { codigo: "CHAMADO_NAO_RESOLVIDO" } });
    expect(await missingDateResponse.json()).toMatchObject({
      erro: { codigo: "CHAMADO_NAO_RESOLVIDO" },
    });
    expect(await futureResponse.json()).toMatchObject({
      erro: { codigo: "DATA_RESOLUCAO_INVALIDA" },
    });
    expect(
      (
        await pool.query<{ total: number }>(
          "SELECT count(*)::int AS total FROM idempotencia WHERE chave=$1",
          [key],
        )
      ).rows[0]?.total,
    ).toBe(0);
  });

  it("oculta chamado de outro dono como inexistente", async () => {
    const numero = await chamado("resolvido");
    const key = randomUUID();
    const foreign = await reabrir(numero, "bruno", key);
    const missing = await reabrir("INC-inexistente", "bruno", randomUUID());
    expect(foreign.status).toBe(404);
    expect(await foreign.json()).toEqual(await missing.json());
    expect(
      (
        await pool.query<{ status: string }>("SELECT status FROM chamados WHERE numero=$1", [
          numero,
        ])
      ).rows[0]?.status,
    ).toBe("resolvido");
    expect(
      (
        await pool.query<{ total: number }>(
          "SELECT count(*)::int AS total FROM idempotencia WHERE chave=$1",
          [key],
        )
      ).rows[0]?.total,
    ).toBe(0);
  });

  it("rejeita chave reutilizada com outro motivo, número ou operação", async () => {
    const numero = await chamado("resolvido");
    const outro = await chamado("resolvido");
    const key = randomUUID();
    expect((await reabrir(numero, "carla", key)).status).toBe(200);
    expect((await reabrir(numero, "carla", key, "Outro motivo")).status).toBe(409);
    expect((await reabrir(outro, "carla", key)).status).toBe(409);
    const app = createApp({ pool, serviceToken });
    expect(
      (
        await app.request(`/chamados/${outro}?dono=carla`, {
          method: "PATCH",
          headers: headers(key),
          body: JSON.stringify({ texto: "Outra operação" }),
        })
      ).status,
    ).toBe(409);
    expect(
      (await pool.query<{ status: string }>("SELECT status FROM chamados WHERE numero=$1", [outro]))
        .rows[0]?.status,
    ).toBe("resolvido");
  });

  it("serializa duas conexões com a mesma chave e uma reabertura", async () => {
    const numero = await chamado("resolvido");
    const key = randomUUID();
    const [first, second] = await Promise.all([
      reabrir(numero, "carla", key),
      reabrir(numero, "carla", key),
    ]);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(EscritaChamadoRespostaSchema.parse(await first.json())).toEqual(
      EscritaChamadoRespostaSchema.parse(await second.json()),
    );
    expect(
      (
        await pool.query<{ total: number }>(
          "SELECT count(*)::int AS total FROM idempotencia WHERE chave=$1",
          [key],
        )
      ).rows[0]?.total,
    ).toBe(1);
    expect(
      (
        await pool.query<{ total: number }>(
          "SELECT count(*)::int AS total FROM atualizacoes WHERE numero=$1",
          [numero],
        )
      ).rows[0]?.total,
    ).toBe(1);
  });

  it("serializa chaves distintas no mesmo chamado e recusa a segunda", async () => {
    const numero = await chamado("resolvido");
    const [first, second] = await Promise.all([
      reabrir(numero, "carla", randomUUID()),
      reabrir(numero, "carla", randomUUID()),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect(
      (
        await pool.query<{ total: number }>(
          "SELECT count(*)::int AS total FROM atualizacoes WHERE numero=$1",
          [numero],
        )
      ).rows[0]?.total,
    ).toBe(1);
  });

  it("semeia Carla com datas relativas e preserva linhas ocupadas ou reabertas", async () => {
    await pool.query(
      `INSERT INTO chamados(numero,tipo,dono_id,titulo,descricao,categoria,prioridade,afetados,status,aberto_em,atualizado_em,resolvido_em)
       VALUES('INC-40301','INC','bruno','Linha privada de Bruno','Não alterar','Software','baixa','pessoa','aberto',now(),now(),NULL)`,
    );
    await seedChamados(pool);
    const recent = await pool.query<{ numero: string; resolvido_em: Date }>(
      "SELECT numero,resolvido_em FROM chamados WHERE dono_id='carla' AND titulo='Erro no SAP voltou após atualização'",
    );
    const old = await pool.query<{ numero: string; resolvido_em: Date }>(
      "SELECT numero,resolvido_em FROM chamados WHERE dono_id='carla' AND titulo='Erro antigo no SAP'",
    );
    expect(recent.rows[0]?.numero).toBe("INC-50301");
    expect(old.rows[0]?.numero).toBe("INC-40302");
    expect(Date.now() - (recent.rows[0]?.resolvido_em.getTime() ?? 0)).toBeLessThan(5 * 86_400_000);
    expect(Date.now() - (old.rows[0]?.resolvido_em.getTime() ?? 0)).toBeGreaterThan(8 * 86_400_000);
    const reopened = await reabrir("INC-50301", "carla", randomUUID());
    expect(reopened.status).toBe(200);
    await seedChamados(pool);
    expect(
      (
        await pool.query<{ dono_id: string; titulo: string }>(
          "SELECT dono_id,titulo FROM chamados WHERE numero='INC-40301'",
        )
      ).rows[0],
    ).toEqual({ dono_id: "bruno", titulo: "Linha privada de Bruno" });
    expect(
      (await pool.query<{ status: string }>("SELECT status FROM chamados WHERE numero='INC-50301'"))
        .rows[0]?.status,
    ).toBe("aberto");
    expect(
      (
        await pool.query<{ total: number }>(
          "SELECT count(*)::int AS total FROM chamados WHERE dono_id='carla' AND titulo='Erro no SAP voltou após atualização'",
        )
      ).rows[0]?.total,
    ).toBe(1);
  });
});
