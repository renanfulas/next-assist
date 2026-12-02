import { createHash } from "node:crypto";
import type { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";
import { describe, expect, it } from "vitest";
import type { CriarChamadoRequest } from "@nexo/shared";
import {
  atualizarChamadoIdempotente,
  ChaveEmConflito,
  ChamadoNaoEncontrado,
  criarChamadoIdempotente,
  obterChamado,
  reabrirChamadoIdempotente,
  sincronizarStatusIdempotente,
} from "../src/repository.js";
import type { ChamadoRow } from "../src/repository/shared.js";

type Row = Record<string, unknown>;
type QueryReply = { rows?: Row[]; rowCount?: number };
type QueryEvent = { client: number; sql: string; values: readonly unknown[] };
type QueryHandler = (
  sql: string,
  values: readonly unknown[],
  client: number,
) => QueryReply | Promise<QueryReply>;

function harness(handler: QueryHandler) {
  const events: QueryEvent[] = [];
  const released: number[] = [];
  let nextClient = 0;
  const pool = {
    connect: async () => {
      const client = ++nextClient;
      const connection = {
        query: async (sql: string, values: readonly unknown[] = []) => {
          events.push({ client, sql, values });
          const reply = await handler(sql, values, client);
          const rows = reply.rows ?? [];
          return {
            command: sql.trim().split(/\s+/, 1)[0] ?? "SELECT",
            rowCount: reply.rowCount ?? rows.length,
            oid: 0,
            fields: [],
            rows,
          } as unknown as QueryResult<QueryResultRow>;
        },
        release: () => released.push(client),
      };
      return connection as unknown as PoolClient;
    },
    query: async (sql: string, values: readonly unknown[] = []) => {
      events.push({ client: 0, sql, values });
      const reply = await handler(sql, values, 0);
      const rows = reply.rows ?? [];
      return {
        command: sql.trim().split(/\s+/, 1)[0] ?? "SELECT",
        rowCount: reply.rowCount ?? rows.length,
        oid: 0,
        fields: [],
        rows,
      } as unknown as QueryResult<QueryResultRow>;
    },
  } as unknown as Pool;
  return { pool, events, released };
}

const chamadoRow: ChamadoRow = {
  numero: "INC-54321",
  tipo: "INC",
  dono_id: "bruno",
  titulo: "VPN indisponível",
  descricao: "Erro 809 no Windows 11",
  categoria: "Rede e VPN",
  prioridade: "media",
  afetados: "pessoa",
  status: "em_andamento",
  aberto_em: new Date("2026-12-01T10:00:00.000Z"),
  atualizado_em: new Date("2026-12-01T11:00:00.000Z"),
  resolvido_em: null,
  prazo_resposta_em: null,
};

const request: CriarChamadoRequest = {
  tipo: "INC",
  donoId: "bruno",
  titulo: chamadoRow.titulo,
  descricao: chamadoRow.descricao,
  categoria: chamadoRow.categoria,
  prioridade: chamadoRow.prioridade,
  afetados: chamadoRow.afetados,
};

const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

const chaves = {
  criacao: "123e4567-e89b-42d3-a456-426614174001",
  criacaoFalha: "123e4567-e89b-42d3-a456-426614174005",
  atualizacao: "123e4567-e89b-42d3-a456-426614174002",
  reabertura: "123e4567-e89b-42d3-a456-426614174003",
  reaberturaFalha: "123e4567-e89b-42d3-a456-426614174006",
  status: "123e4567-e89b-42d3-a456-426614174004",
  statusFalha: "123e4567-e89b-42d3-a456-426614174007",
};

const respostaSalva = {
  recibo: { operacaoId: chaves.criacao, resultado: "aplicada", numeroChamado: chamadoRow.numero },
  chamado: {
    numero: chamadoRow.numero,
    tipo: chamadoRow.tipo,
    donoId: chamadoRow.dono_id,
    titulo: chamadoRow.titulo,
    descricao: chamadoRow.descricao,
    categoria: chamadoRow.categoria,
    prioridade: chamadoRow.prioridade,
    afetados: chamadoRow.afetados,
    status: chamadoRow.status,
    abertoEm: chamadoRow.aberto_em.toISOString(),
    atualizadoEm: chamadoRow.atualizado_em.toISOString(),
    resolvidoEm: null,
    prazoRespostaEm: null,
  },
};

function idemRow(overrides: Partial<Row> = {}): Row {
  return {
    dono_id: "bruno",
    tipo: "criar_chamado",
    hash_requisicao: hash(request),
    resposta: respostaSalva,
    ...overrides,
  };
}

describe("contrato de repositório sem PostgreSQL", () => {
  // O harness prova o protocolo da aplicação; atomicidade real exige os testes PostgreSQL.
  it("reproduz o recibo de criação e mantém a consulta de idempotência sob lock", async () => {
    const { pool, events, released } = harness((sql) =>
      sql.includes("FROM idempotencia") ? { rows: [idemRow()] } : {},
    );

    const result = await criarChamadoIdempotente(pool, chaves.criacao, request);

    expect(result).toEqual({ resposta: respostaSalva, nova: false });
    expect(events.map((event) => event.sql.trim().split(/\s+/, 1)[0])).toEqual([
      "BEGIN",
      "SELECT",
      "SELECT",
      "COMMIT",
    ]);
    expect(events[1]?.sql).toContain("pg_advisory_xact_lock");
    expect(events[2]?.sql).toContain("FOR UPDATE");
    expect(new Set(events.map((event) => event.client))).toEqual(new Set([1]));
    expect(released).toEqual([1]);
  });

  it.each([
    ["payload diferente", idemRow({ hash_requisicao: "hash-de-outro-payload" })],
    ["outro dono", idemRow({ dono_id: "ana" })],
  ])("reverte e libera a conexão quando a mesma chave representa %s", async (_case, saved) => {
    const { pool, events, released } = harness((sql) =>
      sql.includes("FROM idempotencia") ? { rows: [saved] } : {},
    );

    await expect(criarChamadoIdempotente(pool, chaves.criacao, request)).rejects.toBeInstanceOf(
      ChaveEmConflito,
    );

    expect(events.at(-1)?.sql).toBe("ROLLBACK");
    expect(events.every((event) => event.client === 1)).toBe(true);
    expect(released).toEqual([1]);
    expect(events.some((event) => event.sql.startsWith("INSERT INTO chamados"))).toBe(false);
  });

  it("desfaz a criação quando a gravação posterior da chave de idempotência falha", async () => {
    const createdRow: ChamadoRow = { ...chamadoRow, status: "aberto" };
    const { pool, events, released } = harness((sql) => {
      if (sql.includes("FROM idempotencia")) return {};
      if (sql.startsWith("INSERT INTO chamados")) return { rows: [createdRow], rowCount: 1 };
      if (sql.startsWith("INSERT INTO idempotencia")) throw new Error("falha no recibo");
      return {};
    });

    await expect(criarChamadoIdempotente(pool, chaves.criacaoFalha, request)).rejects.toThrow(
      "falha no recibo",
    );

    expect(events.some((event) => event.sql.startsWith("INSERT INTO chamados"))).toBe(true);
    expect(events.filter((event) => event.sql === "COMMIT")).toHaveLength(0);
    expect(events.filter((event) => event.sql === "ROLLBACK")).toHaveLength(1);
    expect(events.at(-1)?.sql).toBe("ROLLBACK");
    expect(new Set(events.map((event) => event.client))).toEqual(new Set([1]));
    expect(released).toEqual([1]);
  });

  it("não lê nem altera chamado de outro dono e desfaz a transação", async () => {
    const { pool, events, released } = harness((sql) => {
      if (sql.includes("FROM chamados")) return { rowCount: 0 };
      return {};
    });

    await expect(
      atualizarChamadoIdempotente(pool, "chave", chamadoRow.numero, "ana", {
        texto: "Complemento da Ana",
      }),
    ).rejects.toBeInstanceOf(ChamadoNaoEncontrado);

    const ownedQuery = events.find((event) => event.sql.includes("FROM chamados"));
    expect(ownedQuery?.sql).toContain("WHERE numero = $1 AND dono_id = $2");
    expect(ownedQuery?.values).toEqual([chamadoRow.numero, "ana"]);
    expect(events.at(-1)?.sql).toBe("ROLLBACK");
    expect(events.some((event) => event.sql.startsWith("UPDATE chamados"))).toBe(false);
    expect(released).toEqual([1]);
  });

  it("reverte atualização, histórico e idempotência quando a gravação do histórico falha", async () => {
    const { pool, events, released } = harness((sql) => {
      if (sql.includes("FROM chamados")) return { rows: [{ existe: 1 }], rowCount: 1 };
      if (sql.startsWith("UPDATE chamados")) return { rows: [chamadoRow], rowCount: 1 };
      if (sql.startsWith("INSERT INTO atualizacoes")) throw new Error("falha controlada");
      return {};
    });

    await expect(
      atualizarChamadoIdempotente(pool, "chave", chamadoRow.numero, "bruno", {
        texto: "Complemento",
      }),
    ).rejects.toThrow("falha controlada");

    expect(events.some((event) => event.sql.startsWith("UPDATE chamados"))).toBe(true);
    expect(events.at(-1)?.sql).toBe("ROLLBACK");
    expect(events.some((event) => event.sql.startsWith("INSERT INTO idempotencia"))).toBe(false);
    expect(new Set(events.map((event) => event.client))).toEqual(new Set([1]));
    expect(released).toEqual([1]);
  });

  it("reproduz a atualização com o mesmo payload e conflita quando o payload da chave muda", async () => {
    const updateRequest = { texto: "Complemento original" };
    const saved: Row = {
      ...idemRow({
        tipo: "atualizar_chamado",
        hash_requisicao: hash({ numero: chamadoRow.numero, texto: updateRequest.texto }),
        resposta: {
          ...respostaSalva,
          recibo: { ...respostaSalva.recibo, operacaoId: chaves.atualizacao },
        },
      }),
    };
    const makePool = () =>
      harness((sql) => {
        if (sql.includes("FROM chamados")) return { rows: [{ existe: 1 }], rowCount: 1 };
        if (sql.includes("FROM idempotencia")) return { rows: [saved] };
        return {};
      });
    const replayHarness = makePool();

    await expect(
      atualizarChamadoIdempotente(
        replayHarness.pool,
        chaves.atualizacao,
        chamadoRow.numero,
        "bruno",
        updateRequest,
      ),
    ).resolves.toEqual(saved.resposta);
    expect(replayHarness.events.some((event) => event.sql.startsWith("UPDATE chamados"))).toBe(
      false,
    );
    expect(replayHarness.events.map((event) => event.client)).toEqual([1, 1, 1, 1, 1]);
    expect(replayHarness.events[1]?.sql).toContain("pg_advisory_xact_lock");
    expect(replayHarness.released).toEqual([1]);

    const conflictHarness = makePool();
    await expect(
      atualizarChamadoIdempotente(
        conflictHarness.pool,
        chaves.atualizacao,
        chamadoRow.numero,
        "bruno",
        { texto: "Payload diferente" },
      ),
    ).rejects.toBeInstanceOf(ChaveEmConflito);
    expect(conflictHarness.events.at(-1)?.sql).toBe("ROLLBACK");
    expect(conflictHarness.released).toEqual([1]);
  });

  it("reproduz o recibo de reabertura sem repetir a operação e rejeita motivo divergente", async () => {
    const numero = chamadoRow.numero;
    const motivo = "O erro voltou";
    const savedResponse = {
      ...respostaSalva,
      recibo: { ...respostaSalva.recibo, operacaoId: chaves.reabertura },
    };
    const saved: Row = idemRow({
      tipo: "reabrir_chamado",
      hash_requisicao: hash({ numero, motivo }),
      resposta: savedResponse,
    });
    const makePool = () =>
      harness((sql) => {
        if (sql.includes("FROM chamados")) {
          return {
            rows: [
              {
                ...chamadoRow,
                status: "resolvido",
                resolvido_em: new Date("2026-12-01T09:00:00.000Z"),
              },
            ],
          };
        }
        if (sql.includes("FROM idempotencia")) return { rows: [saved] };
        return {};
      });
    const replayHarness = makePool();

    await expect(
      reabrirChamadoIdempotente(replayHarness.pool, chaves.reabertura, numero, "bruno", {
        motivo,
      }),
    ).resolves.toEqual(savedResponse);
    expect(replayHarness.events.some((event) => event.sql.includes("clock_timestamp"))).toBe(
      false,
    );
    expect(replayHarness.events.some((event) => event.sql.startsWith("UPDATE chamados"))).toBe(
      false,
    );

    const conflictHarness = makePool();
    await expect(
      reabrirChamadoIdempotente(conflictHarness.pool, chaves.reabertura, numero, "bruno", {
        motivo: "Outro motivo",
      }),
    ).rejects.toBeInstanceOf(ChaveEmConflito);
    expect(conflictHarness.events.at(-1)?.sql).toBe("ROLLBACK");
  });

  it("desfaz a reabertura e o histórico se a gravação posterior da idempotência falhar", async () => {
    const { pool, events, released } = harness((sql) => {
      if (sql.includes("FROM chamados")) {
        return {
          rows: [
            {
              ...chamadoRow,
              status: "resolvido",
              resolvido_em: new Date("2026-12-01T09:00:00.000Z"),
            },
          ],
        };
      }
      if (sql.includes("FROM idempotencia")) return {};
      if (sql.includes("clock_timestamp")) {
        return { rows: [{ dentro_da_janela: true, data_futura: false }] };
      }
      if (sql.startsWith("UPDATE chamados")) {
        return {
          rows: [{ ...chamadoRow, status: "aberto", resolvido_em: null }],
          rowCount: 1,
        };
      }
      if (sql.startsWith("INSERT INTO idempotencia")) throw new Error("falha no recibo");
      return {};
    });

    await expect(
      reabrirChamadoIdempotente(pool, chaves.reaberturaFalha, chamadoRow.numero, "bruno", {
        motivo: "O erro voltou",
      }),
    ).rejects.toThrow("falha no recibo");

    expect(events.some((event) => event.sql.startsWith("UPDATE chamados"))).toBe(true);
    expect(events.some((event) => event.sql.startsWith("INSERT INTO atualizacoes"))).toBe(true);
    expect(events.filter((event) => event.sql === "COMMIT")).toHaveLength(0);
    expect(events.filter((event) => event.sql === "ROLLBACK")).toHaveLength(1);
    expect(events.at(-1)?.sql).toBe("ROLLBACK");
    expect(new Set(events.map((event) => event.client))).toEqual(new Set([1]));
    expect(released).toEqual([1]);
  });

  it("limita a leitura ao dono mesmo sem resultado", async () => {
    const { pool, events } = harness(() => ({ rows: [] }));

    await expect(obterChamado(pool, chamadoRow.numero, "ana")).resolves.toBeNull();

    expect(events).toHaveLength(1);
    expect(events[0]?.sql).toContain("WHERE numero = $1 AND dono_id = $2");
    expect(events[0]?.values).toEqual([chamadoRow.numero, "ana"]);
    expect(events[0]?.client).toBe(0);
  });

  it("marca uma sequência antiga como superada e repete exatamente o recibo salvo", async () => {
    let saved: Row | undefined;
    const { pool, events, released } = harness((sql, values) => {
      if (sql.includes("FROM chamados")) {
        return values[1] === "bruno" ? { rows: [chamadoRow] } : { rows: [] };
      }
      if (sql.includes("FROM idempotencia")) return { rows: saved ? [saved] : [] };
      if (sql.includes("FROM sincronizacoes_status")) return { rows: [{ ultima_sequencia: 2 }] };
      if (sql.startsWith("INSERT INTO idempotencia")) {
        saved = {
          dono_id: "bruno",
          tipo: "sincronizar_status",
          hash_requisicao: values[2],
          resposta: typeof values[3] === "string" ? JSON.parse(values[3]) : null,
        };
      }
      return {};
    });
    const statusRequest = {
      conversaId: "conversa-42",
      numeroChamado: chamadoRow.numero,
      sequencia: 1,
      statusDesejado: "aguardando_analista" as const,
    };

    const first = await sincronizarStatusIdempotente(pool, chaves.status, "bruno", statusRequest);
    const replay = await sincronizarStatusIdempotente(pool, chaves.status, "bruno", statusRequest);

    expect(first.recibo.resultado).toBe("superada");
    expect(replay).toEqual(first);
    expect(events.filter((event) => event.sql.startsWith("UPDATE chamados"))).toHaveLength(0);
    expect(events.filter((event) => event.sql.startsWith("INSERT INTO idempotencia"))).toHaveLength(
      1,
    );
    const transactionEvents = events.filter((event) =>
      ["BEGIN", "COMMIT", "ROLLBACK"].includes(event.sql),
    );
    expect(transactionEvents.map((event) => event.sql)).toEqual([
      "BEGIN",
      "COMMIT",
      "BEGIN",
      "COMMIT",
    ]);
    expect(new Set(events.map((event) => event.client))).toEqual(new Set([1, 2]));
    expect(released).toEqual([1, 2]);

    await expect(
      sincronizarStatusIdempotente(pool, chaves.status, "bruno", {
        ...statusRequest,
        sequencia: 3,
        statusDesejado: "em_andamento",
      }),
    ).rejects.toBeInstanceOf(ChaveEmConflito);
    await expect(
      sincronizarStatusIdempotente(pool, chaves.status, "ana", statusRequest),
    ).rejects.toBeInstanceOf(ChamadoNaoEncontrado);
    expect(events.at(-1)?.sql).toBe("ROLLBACK");
    expect(events.filter((event) => event.sql.includes("pg_advisory_xact_lock"))).toHaveLength(4);
    expect(events.filter((event) => event.sql.startsWith("INSERT INTO idempotencia"))).toHaveLength(
      1,
    );
    expect(released).toEqual([1, 2, 3, 4]);
    expect(events.filter((event) => event.sql.includes("pg_advisory_xact_lock"))).toHaveLength(4);
  });

  it("desfaz status e vínculo se a gravação posterior do recibo falhar", async () => {
    const { pool, events, released } = harness((sql) => {
      if (sql.includes("FROM chamados")) return { rows: [chamadoRow] };
      if (sql.includes("FROM idempotencia")) return {};
      if (sql.includes("FROM sincronizacoes_status")) return { rows: [{ ultima_sequencia: 0 }] };
      if (sql.startsWith("UPDATE chamados")) {
        return {
          rows: [{ ...chamadoRow, status: "aguardando_analista" }],
          rowCount: 1,
        };
      }
      if (sql.startsWith("INSERT INTO idempotencia")) throw new Error("falha no recibo");
      return {};
    });

    await expect(
      sincronizarStatusIdempotente(pool, chaves.statusFalha, "bruno", {
        conversaId: "conversa-falha",
        numeroChamado: chamadoRow.numero,
        sequencia: 1,
        statusDesejado: "aguardando_analista",
      }),
    ).rejects.toThrow("falha no recibo");

    expect(events.some((event) => event.sql.startsWith("INSERT INTO sincronizacoes_status"))).toBe(
      true,
    );
    expect(events.some((event) => event.sql.startsWith("UPDATE chamados"))).toBe(true);
    expect(events.filter((event) => event.sql === "COMMIT")).toHaveLength(0);
    expect(events.filter((event) => event.sql === "ROLLBACK")).toHaveLength(1);
    expect(events.at(-1)?.sql).toBe("ROLLBACK");
    expect(new Set(events.map((event) => event.client))).toEqual(new Set([1]));
    expect(released).toEqual([1]);
  });
});
