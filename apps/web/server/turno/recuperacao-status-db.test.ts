import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getWebPool } from "../infra/db";
import { reivindicarStatusPendentes } from "./processar";

try {
  process.loadEnvFile("../../.env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

const schema = `recuperacao_${randomUUID().replaceAll("-", "")}`;
const conversas = Array.from({ length: 14 }, (_, indice) => `conversa-${indice}`);
let clienteA: PoolClient | undefined;
let clienteB: PoolClient | undefined;

function executor(cliente: PoolClient) {
  return { query: (texto: string, valores: unknown[]) => cliente.query(texto, valores) };
}

async function inserirOperacoes(ids: readonly string[]) {
  const cliente = clienteA;
  if (!cliente) throw new Error("Cliente de teste não inicializado.");
  for (const [sequencia, conversaId] of ids.entries()) {
    await cliente.query(
      "INSERT INTO operacoes(id,conversa_id,tipo,dono_id,payload,status,sequencia) VALUES($1,$2,'sincronizar_status','funcionario-teste',$3,'pendente',$4)",
      [
        randomUUID(),
        conversaId,
        {
          conversaId,
          numeroChamado: "INC-TESTE",
          sequencia: sequencia + 1,
          statusDesejado: "resolvido",
        },
        sequencia + 1,
      ],
    );
  }
}

describe.skipIf(!process.env.WEB_DATABASE_URL)("reivindicação justa de status pendentes", () => {
  beforeAll(async () => {
    clienteA = await getWebPool().connect();
    clienteB = await getWebPool().connect();
    await clienteA.query(`CREATE SCHEMA ${schema}`);
    await clienteA.query(`SET search_path TO ${schema}`);
    await clienteB.query(`SET search_path TO ${schema}`);
    await clienteA.query(`
      CREATE TABLE operacoes (
        id uuid PRIMARY KEY,
        conversa_id text NOT NULL,
        tipo text NOT NULL,
        dono_id text NOT NULL,
        payload jsonb NOT NULL,
        status text NOT NULL,
        sequencia integer NOT NULL,
        recuperacao_tentada_em timestamptz
      )
    `);
    await clienteA.query(`
      CREATE INDEX operacoes_status_pendentes_recuperacao
      ON operacoes (recuperacao_tentada_em, conversa_id, sequencia, id)
      WHERE tipo = 'sincronizar_status' AND status = 'pendente'
    `);
  });

  afterAll(async () => {
    if (clienteA) {
      await clienteA.query("SET search_path TO public");
      await clienteA.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      clienteA.release();
    }
    if (clienteB) {
      await clienteB.query("SET search_path TO public");
      clienteB.release();
    }
  });

  afterEach(async () => {
    await clienteA?.query("TRUNCATE operacoes");
  });

  it("distribui lotes sucessivos e volta às tentativas mais antigas", async () => {
    await inserirOperacoes(conversas.slice(0, 6));
    const db = clienteA;
    if (!db) throw new Error("Cliente de teste não inicializado.");

    const primeiraTentativa = await reivindicarStatusPendentes(executor(db));
    const segundaTentativa = await reivindicarStatusPendentes(executor(db));
    const semElegiveis = await reivindicarStatusPendentes(executor(db));

    expect(primeiraTentativa).toHaveLength(4);
    expect(segundaTentativa).toHaveLength(2);
    expect(new Set([...primeiraTentativa, ...segundaTentativa]).size).toBe(6);
    expect(semElegiveis).toEqual([]);

    await db.query(
      "UPDATE operacoes SET recuperacao_tentada_em=now()-interval '32 seconds' WHERE conversa_id=ANY($1::text[])",
      [primeiraTentativa],
    );
    await db.query(
      "UPDATE operacoes SET recuperacao_tentada_em=now()-interval '31 seconds' WHERE conversa_id=ANY($1::text[])",
      [segundaTentativa],
    );
    const retomadasAntigas = await reivindicarStatusPendentes(executor(db));
    const retomadasRestantes = await reivindicarStatusPendentes(executor(db));

    expect(new Set(retomadasAntigas)).toEqual(new Set(primeiraTentativa));
    expect(new Set(retomadasRestantes)).toEqual(new Set(segundaTentativa));
  });

  it("reivindica lotes diferentes quando duas varreduras concorrem", async () => {
    const ids = conversas.slice(6);
    await inserirOperacoes(ids);
    const a = clienteA;
    const b = clienteB;
    if (!a || !b) throw new Error("Clientes de teste não inicializados.");

    await a.query("BEGIN");
    const primeiroLote = await reivindicarStatusPendentes(executor(a));
    await b.query("BEGIN");
    const segundoLote = await reivindicarStatusPendentes(executor(b));
    await Promise.all([a.query("COMMIT"), b.query("COMMIT")]);

    expect(primeiroLote).toHaveLength(4);
    expect(segundoLote).toHaveLength(4);
    expect(new Set([...primeiroLote, ...segundoLote])).toEqual(new Set(ids));
  });
});
