import { EstadoConversaSchema } from "@nexo/shared";
import type { PoolClient } from "pg";
import { z } from "zod";
import { getWebPool } from "../infra/db";
import { invalidarCacheChamados } from "../infra/cache-chamados";
import { registrarFalhaOperacional } from "../infra/log-operacional";
import { ErroDefinitivo, executarOperacao } from "../infra/tickets";
import { redigirResposta } from "../redacao/respostas";
import {
  COLUNAS_OPERACAO,
  evento,
  OperacaoRowSchema,
  operacaoDaLinha,
  type OperacaoRow,
} from "./eventos";
import { notificarConversa } from "./sinais";

async function lerConversa(
  client: PoolClient,
  conversaId: string,
): Promise<{ versao: number; agentAtivo: boolean }> {
  const conversa = await client.query("SELECT versao,estado FROM conversas WHERE id=$1", [
    conversaId,
  ]);
  const versao = z.number().parse(conversa.rows[0]?.versao);
  const estado = EstadoConversaSchema.parse(conversa.rows[0]?.estado);
  return { versao, agentAtivo: estado.estado === "agent" };
}

async function emTransacao<T>(acao: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getWebPool().connect();
  try {
    await client.query("BEGIN");
    const resultado = await acao(client);
    await client.query("COMMIT");
    return resultado;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Etapa 5: o orquestrador executa o efeito autorizado no legado. Só o recibo confirma o sucesso;
 * falha transitória deixa a operação pendente para nova tentativa com a mesma chave.
 */
export async function recuperarOperacao(id: string): Promise<void> {
  const result = await getWebPool().query(`SELECT ${COLUNAS_OPERACAO} FROM operacoes WHERE id=$1`, [
    id,
  ]);
  const row = OperacaoRowSchema.parse(result.rows[0]);
  if (row.status !== "pendente") return;
  const operacao = operacaoDaLinha(row);

  let recibo: Awaited<ReturnType<typeof executarOperacao>>;
  try {
    recibo = await executarOperacao(operacao);
  } catch (error) {
    if (error instanceof ErroDefinitivo)
      await registrarRecusa(id, row.conversa_id, row.tipo, error);
    else
      registrarFalhaOperacional(
        {
          etapa: "execucao_legado",
          conversaId: row.conversa_id,
          ...(row.turno_id ? { turnoId: row.turno_id } : {}),
          operacaoId: row.id,
        },
        error,
      );
    return;
  }

  // Erro ao gravar o recibo também é tratado como transitório: a operação segue pendente.
  try {
    await registrarRecibo(row, recibo);
  } catch (error: unknown) {
    registrarFalhaOperacional(
      {
        etapa: "persistencia_recibo",
        conversaId: row.conversa_id,
        ...(row.turno_id ? { turnoId: row.turno_id } : {}),
        operacaoId: row.id,
      },
      error,
    );
    return;
  }
}

async function registrarRecibo(
  row: OperacaoRow,
  recibo: Awaited<ReturnType<typeof executarOperacao>>,
): Promise<void> {
  const id = row.id;
  const aplicada = await emTransacao(async (client) => {
    const changed = await client.query(
      "UPDATE operacoes SET status='aplicada',recibo=$2 WHERE id=$1 AND status='pendente' RETURNING conversa_id",
      [id, recibo],
    );
    if (!changed.rowCount) return false;
    const { versao, agentAtivo } = await lerConversa(client, row.conversa_id);
    await evento(
      client,
      row.conversa_id,
      versao,
      "ReciboRecebido",
      { recibo },
      { papel: "sistema" },
    );
    if (row.tipo === "sincronizar_status") {
      const resposta =
        recibo.resultado === "superada"
          ? ({ codigo: "status_superado" } as const)
          : ({ codigo: "status_sincronizado" } as const);
      await evento(
        client,
        row.conversa_id,
        versao,
        "StatusChamadoSincronizado",
        { texto: redigirResposta(resposta), recibo },
        { papel: "sistema" },
      );
    } else if (agentAtivo) {
      await evento(
        client,
        row.conversa_id,
        versao,
        "RespostaPublicada",
        {
          texto: redigirResposta({
            codigo: "chamado_confirmado",
            numeroChamado: recibo.numeroChamado,
          }),
        },
        { papel: "assistente" },
      );
    }
    return true;
  });
  if (aplicada) {
    await invalidarCacheChamados(row.dono_id);
    notificarConversa(row.conversa_id);
  }
}

async function registrarRecusa(
  id: string,
  conversaId: string,
  tipo: string,
  error: ErroDefinitivo,
): Promise<void> {
  const recusada = await emTransacao(async (client) => {
    const changed = await client.query(
      "UPDATE operacoes SET status='recusada' WHERE id=$1 AND status='pendente' RETURNING conversa_id",
      [id],
    );
    if (!changed.rowCount) return false;
    const { versao, agentAtivo } = await lerConversa(client, conversaId);
    await evento(
      client,
      conversaId,
      versao,
      "OperacaoRecusada",
      { operacaoId: id, motivo: error.message },
      { papel: "sistema" },
    );
    if (tipo !== "sincronizar_status" && agentAtivo) {
      await evento(
        client,
        conversaId,
        versao,
        "RespostaPublicada",
        { texto: redigirResposta({ codigo: "envio_recusado" }) },
        { papel: "assistente" },
      );
    }
    return true;
  });
  if (recusada) notificarConversa(conversaId);
}

/** Entrega as sincronizações de status pendentes da conversa, em ordem de sequência. */
export async function recuperarStatusDaConversa(conversaId: string): Promise<void> {
  const result = await getWebPool().query(
    "SELECT id FROM operacoes WHERE conversa_id=$1 AND tipo='sincronizar_status' AND status='pendente' ORDER BY sequencia,id",
    [conversaId],
  );
  for (const row of result.rows)
    await recuperarOperacao(z.object({ id: z.string().uuid() }).parse(row).id);
}
