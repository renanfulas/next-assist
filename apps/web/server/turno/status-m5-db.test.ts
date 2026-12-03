import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getWebPool } from "../infra/db";
import { recuperarOperacao, recuperarSincronizacoesPendentes } from "./processar";

try {
  process.loadEnvFile("../../.env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

const sufixo = randomUUID();
const dono = `status-m5-${sufixo}`;
const conversa = `conversa-${sufixo}`;
const numero = `INC-${sufixo.slice(0, 8)}`;
const primeira = randomUUID();
const segunda = randomUUID();
const terceira = randomUUID();
const chamado = {
  numero,
  tipo: "INC",
  donoId: dono,
  titulo: "Status M5",
  descricao: "Teste",
  categoria: "Acesso",
  prioridade: "media",
  afetados: "pessoa",
  status: "em_andamento",
  abertoEm: "2026-11-30T12:00:00.000Z",
  atualizadoEm: "2026-11-30T12:00:00.000Z",
  resolvidoEm: null,
  prazoRespostaEm: null,
};

async function inserirOperacao(id: string, sequencia: number, statusDesejado: string) {
  await getWebPool().query(
    "INSERT INTO operacoes(id,conversa_id,tipo,dono_id,payload,status,sequencia) VALUES($1,$2,'sincronizar_status',$3,$4,'pendente',$5)",
    [
      id,
      conversa,
      dono,
      { conversaId: conversa, numeroChamado: numero, sequencia, statusDesejado },
      sequencia,
    ],
  );
}

describe.skipIf(!process.env.WEB_DATABASE_URL)("outbox de status M5", () => {
  beforeAll(async () => {
    const db = getWebPool();
    await db.query(
      "INSERT INTO usuarios(id,nome,email,area,papel) VALUES($1,'Teste M5',$2,'Teste','funcionario')",
      [dono, `${sufixo}@nexo.local`],
    );
    await db.query(
      "INSERT INTO conversas(id,funcionario_id,estado,versao,chamado_foco) VALUES($1,$2,$3,2,$4)",
      [
        conversa,
        dono,
        {
          conversaId: conversa,
          versao: 2,
          estado: "analista_atendendo",
          funcionarioId: dono,
          analistaResponsavel: "analista-teste",
          rascunho: null,
        },
        numero,
      ],
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  afterAll(async () => {
    const db = getWebPool();
    await db.query("DELETE FROM eventos WHERE conversa_id=$1", [conversa]);
    await db.query("DELETE FROM operacoes WHERE conversa_id=$1", [conversa]);
    await db.query("DELETE FROM conversas WHERE id=$1", [conversa]);
    await db.query("DELETE FROM usuarios WHERE id=$1", [dono]);
  });

  it("guarda falha transitória e retoma a mesma operação quando o serviço volta", async () => {
    await inserirOperacao(terceira, 3, "resolvido");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 503 })),
    );
    await recuperarSincronizacoesPendentes(conversa);
    expect(
      (await getWebPool().query("SELECT status,recibo FROM operacoes WHERE id=$1", [terceira]))
        .rows[0],
    ).toMatchObject({ status: "pendente", recibo: null });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          recibo: { operacaoId: terceira, resultado: "aplicada", numeroChamado: numero },
          chamado,
        }),
      ),
    );
    await recuperarSincronizacoesPendentes(conversa);
    expect(
      (await getWebPool().query("SELECT status,recibo FROM operacoes WHERE id=$1", [terceira]))
        .rows[0],
    ).toMatchObject({
      status: "aplicada",
      recibo: { operacaoId: terceira, resultado: "aplicada", numeroChamado: numero },
    });
    expect(
      (
        await getWebPool().query(
          "SELECT count(*)::int AS total FROM eventos WHERE conversa_id=$1 AND tipo='StatusChamadoSincronizado'",
          [conversa],
        )
      ).rows[0]?.total,
    ).toBe(1);
  });

  it("persiste recibo superado e não repete HTTP depois de aplicar 2→1→1", async () => {
    await inserirOperacao(primeira, 1, "aguardando_analista");
    await inserirOperacao(segunda, 2, "em_andamento");
    const chamada = vi.fn(async (_url: URL, init: RequestInit) => {
      const body: unknown = JSON.parse(String(init.body));
      const sequencia =
        typeof body === "object" && body !== null && "sequencia" in body ? body.sequencia : null;
      const id =
        init.headers instanceof Headers
          ? init.headers.get("Idempotency-Key")
          : (init.headers as Record<string, string>)["Idempotency-Key"];
      return Response.json({
        recibo: {
          operacaoId: id,
          resultado: sequencia === 1 ? "superada" : "aplicada",
          numeroChamado: numero,
        },
        chamado,
      });
    });
    vi.stubGlobal("fetch", chamada);
    await recuperarOperacao(segunda);
    await recuperarOperacao(primeira);
    await recuperarOperacao(primeira);
    expect(chamada).toHaveBeenCalledTimes(2);
    expect(
      (await getWebPool().query("SELECT recibo FROM operacoes WHERE id=$1", [segunda])).rows[0]
        ?.recibo,
    ).toMatchObject({ resultado: "aplicada", numeroChamado: numero });
    expect(
      (await getWebPool().query("SELECT recibo FROM operacoes WHERE id=$1", [primeira])).rows[0]
        ?.recibo,
    ).toMatchObject({ resultado: "superada", numeroChamado: numero });
    expect(
      (
        await getWebPool().query(
          "SELECT count(*)::int AS total FROM eventos WHERE conversa_id=$1 AND tipo='StatusChamadoSincronizado'",
          [conversa],
        )
      ).rows[0]?.total,
    ).toBe(3);
  });
});
