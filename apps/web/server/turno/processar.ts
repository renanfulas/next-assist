import { z } from "zod";
import { getLockPool, getWebPool } from "../infra/db";
import { registrarFalhaOperacional } from "../infra/log-operacional";
import { montarContexto, revalidarChamados } from "./etapa-contexto";
import { decidirTurno } from "./etapa-decidir";
import { recuperarOperacao, recuperarStatusDaConversa } from "./etapa-efeito";
import { gravarTurno } from "./etapa-gravar";
import { interpretarTurno } from "./etapa-interpretar";

export { recuperarOperacao } from "./etapa-efeito";

const MAXIMO_STATUS_POR_VARREDURA = 4;
const INTERVALO_RECUPERACAO_STATUS_MS = 30_000;

const ConversaStatusPendenteSchema = z.object({ conversa_id: z.string() });

type ExecutorConsulta = {
  query: (texto: string, valores: unknown[]) => Promise<{ rows: unknown[] }>;
};

export async function reivindicarStatusPendentes(
  executor: ExecutorConsulta = getWebPool(),
): Promise<string[]> {
  const result = await executor.query(
    `WITH candidatas AS (
       SELECT operacao.id
       FROM operacoes AS operacao
       WHERE operacao.tipo='sincronizar_status'
         AND operacao.status='pendente'
         AND operacao.sequencia IS NOT NULL
         AND (
           operacao.recuperacao_tentada_em IS NULL OR
           operacao.recuperacao_tentada_em <= now() - $1::int * interval '1 millisecond'
         )
         AND NOT EXISTS (
           SELECT 1
           FROM operacoes AS anterior
           WHERE anterior.conversa_id=operacao.conversa_id
             AND anterior.tipo='sincronizar_status'
             AND anterior.status='pendente'
             AND anterior.sequencia IS NOT NULL
             AND (anterior.sequencia, anterior.id) < (operacao.sequencia, operacao.id)
         )
       ORDER BY operacao.recuperacao_tentada_em ASC NULLS LAST,
                operacao.conversa_id,
                operacao.sequencia,
                operacao.id
       LIMIT $2::int
       FOR UPDATE OF operacao SKIP LOCKED
     )
     UPDATE operacoes AS operacao
     SET recuperacao_tentada_em=now()
     FROM candidatas
     WHERE operacao.id=candidatas.id
     RETURNING operacao.conversa_id`,
    [INTERVALO_RECUPERACAO_STATUS_MS, MAXIMO_STATUS_POR_VARREDURA],
  );
  return result.rows.map((row: unknown) => ConversaStatusPendenteSchema.parse(row).conversa_id);
}

/**
 * Um turno, em ordem: o código monta o contexto, o modelo interpreta e propõe, o kernel decide,
 * a decisão é gravada com o Registro de Decisão e o orquestrador executa o efeito autorizado.
 */
async function processarUm(conversaId: string, turnoId: string): Promise<void> {
  const lido = await montarContexto(conversaId, turnoId);
  if (!lido) return;
  const interpretado = await interpretarTurno(lido);
  // Confirmação por texto também exige leitura atual do legado antes de decidir.
  const contexto =
    interpretado.interpretacao?.proposta.acao === "confirmar_rascunho"
      ? await revalidarChamados(lido)
      : lido;
  const decidido = decidirTurno(contexto, interpretado);
  const operacaoParaEnviar = await gravarTurno(contexto, interpretado, decidido);
  if (operacaoParaEnviar) await recuperarOperacao(operacaoParaEnviar);
}

async function comLockDaConversa(conversaId: string, acao: () => Promise<void>): Promise<void> {
  const lock = await getLockPool().connect();
  try {
    await lock.query("SELECT pg_advisory_lock(hashtextextended($1, 0))", [conversaId]);
    await acao();
  } finally {
    await lock.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [conversaId]);
    lock.release();
  }
}

/** Todas as entregas de status desta conversa compartilham o lock do turno. */
export async function recuperarSincronizacoesPendentes(conversaId?: string): Promise<void> {
  const ids = conversaId ? [conversaId] : await reivindicarStatusPendentes();
  await Promise.all(
    ids.map(async (id) => {
      try {
        await comLockDaConversa(id, () => recuperarStatusDaConversa(id));
      } catch (error: unknown) {
        registrarFalhaOperacional({ etapa: "recuperacao_status", conversaId: id }, error);
      }
    }),
  );
}

export async function processarConversa(conversaId: string): Promise<void> {
  await comLockDaConversa(conversaId, async () => {
    await recuperarStatusDaConversa(conversaId);
    const pendentes = await getWebPool().query(
      "SELECT id FROM turnos WHERE conversa_id=$1 AND status='pendente' ORDER BY criado_em,id",
      [conversaId],
    );
    for (const row of pendentes.rows) await processarUm(conversaId, z.string().parse(row.id));
    const operacoes = await getWebPool().query(
      "SELECT id FROM operacoes WHERE conversa_id=$1 AND status='pendente' ORDER BY id",
      [conversaId],
    );
    for (const row of operacoes.rows) await recuperarOperacao(z.string().parse(row.id));
  });
}
