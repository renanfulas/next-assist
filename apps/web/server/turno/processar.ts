import { z } from "zod";
import { getLockPool, getWebPool } from "../infra/db";
import { montarContexto, revalidarChamados } from "./etapa-contexto";
import { decidirTurno } from "./etapa-decidir";
import { recuperarOperacao, recuperarStatusDaConversa } from "./etapa-efeito";
import { gravarTurno } from "./etapa-gravar";
import { interpretarTurno } from "./etapa-interpretar";

export { recuperarOperacao } from "./etapa-efeito";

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
  const ids = conversaId
    ? [conversaId]
    : (
        await getWebPool().query(
          "SELECT DISTINCT conversa_id FROM operacoes WHERE tipo='sincronizar_status' AND status='pendente' ORDER BY conversa_id LIMIT 4",
        )
      ).rows.map((row: unknown) => z.object({ conversa_id: z.string() }).parse(row).conversa_id);
  await Promise.allSettled(
    ids.map((id) => comLockDaConversa(id, () => recuperarStatusDaConversa(id))),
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
