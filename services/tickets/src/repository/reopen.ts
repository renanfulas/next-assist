import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type { ReabrirChamadoRequest } from "@nexo/shared";
import { EscritaChamadoRespostaSchema } from "@nexo/shared";
import {
  ChaveEmConflito,
  ChamadoNaoEncontrado,
  ReaberturaRecusada,
  buscarIdempotencia,
  ticketColumns,
  toChamado,
  type ChamadoRow,
  type EscritaChamadoResposta,
} from "./shared.js";

/** Reabre somente um chamado resolvido do dono dentro da janela de sete dias. */
export async function reabrirChamadoIdempotente(
  pool: Pool,
  chave: string,
  numero: string,
  donoId: string,
  request: ReabrirChamadoRequest,
): Promise<EscritaChamadoResposta> {
  const hash = createHash("sha256")
    .update(JSON.stringify({ numero, motivo: request.motivo }))
    .digest("hex");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [chave]);
    const owned = await client.query<ChamadoRow>(
      `SELECT ${ticketColumns} FROM chamados WHERE numero=$1 AND dono_id=$2 FOR UPDATE`,
      [numero, donoId],
    );
    const row = owned.rows[0];
    if (!row) throw new ChamadoNaoEncontrado();
    const previous = await buscarIdempotencia(client, chave);
    const existing = previous.rows[0];
    if (existing) {
      if (
        existing.dono_id !== donoId ||
        existing.tipo !== "reabrir_chamado" ||
        existing.hash_requisicao !== hash
      )
        throw new ChaveEmConflito();
      const resposta = EscritaChamadoRespostaSchema.parse(existing.resposta);
      await client.query("COMMIT");
      return resposta;
    }
    if (row.status !== "resolvido" || !row.resolvido_em) {
      throw new ReaberturaRecusada(
        "CHAMADO_NAO_RESOLVIDO",
        "Somente chamados resolvidos podem ser reabertos.",
      );
    }
    // Mede o prazo depois da espera pelo bloqueio; now() manteria o início da transação.
    const janela = await client.query<{ dentro_da_janela: boolean; data_futura: boolean }>(
      `WITH instante AS (SELECT clock_timestamp() AS agora)
       SELECT $1::timestamptz >= agora - interval '7 days' AS dentro_da_janela,
              $1::timestamptz > agora AS data_futura FROM instante`,
      [row.resolvido_em],
    );
    if (janela.rows[0]?.data_futura) {
      throw new ReaberturaRecusada(
        "DATA_RESOLUCAO_INVALIDA",
        "A data de resolução do chamado é inválida.",
      );
    }
    if (!janela.rows[0]?.dentro_da_janela) {
      throw new ReaberturaRecusada(
        "PRAZO_REABERTURA_ENCERRADO",
        "O prazo de sete dias para reabrir este chamado terminou.",
      );
    }
    const updated = await client.query<ChamadoRow>(
      `UPDATE chamados SET status='aberto',resolvido_em=NULL,atualizado_em=now()
       WHERE numero=$1 AND dono_id=$2 RETURNING ${ticketColumns}`,
      [numero, donoId],
    );
    const reopened = updated.rows[0];
    if (!reopened) throw new ChamadoNaoEncontrado();
    await client.query("INSERT INTO atualizacoes(numero,autor,texto) VALUES($1,$2,$3)", [
      numero,
      donoId,
      request.motivo,
    ]);
    const resposta = EscritaChamadoRespostaSchema.parse({
      recibo: { operacaoId: chave, resultado: "aplicada", numeroChamado: numero },
      chamado: toChamado(reopened),
    });
    await client.query(
      "INSERT INTO idempotencia(chave,dono_id,tipo,hash_requisicao,resposta) VALUES($1,$2,'reabrir_chamado',$3,$4::jsonb)",
      [chave, donoId, hash, JSON.stringify(resposta)],
    );
    await client.query("COMMIT");
    return resposta;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
