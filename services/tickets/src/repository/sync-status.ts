import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type { Chamado, SincronizarStatusRequest } from "@nexo/shared";
import { EscritaChamadoRespostaSchema } from "@nexo/shared";
import {
  ChaveEmConflito,
  ChamadoNaoEncontrado,
  buscarIdempotencia,
  ticketColumns,
  toChamado,
  type ChamadoRow,
  type EscritaChamadoResposta,
} from "./shared.js";

/** Ordena o status pelo vínculo conversa/chamado; cada chave conserva seu recibo original. */
export async function sincronizarStatusIdempotente(
  pool: Pool,
  chave: string,
  donoId: string,
  request: SincronizarStatusRequest,
): Promise<EscritaChamadoResposta> {
  const hash = createHash("sha256").update(JSON.stringify(request)).digest("hex");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [chave]);
    // A linha do chamado serializa sequências concorrentes inclusive antes da primeira linha do vínculo.
    const owned = await client.query<ChamadoRow>(
      `SELECT ${ticketColumns} FROM chamados WHERE numero=$1 AND dono_id=$2 FOR UPDATE`,
      [request.numeroChamado, donoId],
    );
    const ownedRow = owned.rows[0];
    if (!ownedRow) throw new ChamadoNaoEncontrado();
    const previous = await buscarIdempotencia(client, chave);
    const existing = previous.rows[0];
    if (existing) {
      if (
        existing.dono_id !== donoId ||
        existing.tipo !== "sincronizar_status" ||
        existing.hash_requisicao !== hash
      )
        throw new ChaveEmConflito();
      const resposta = EscritaChamadoRespostaSchema.parse(existing.resposta);
      await client.query("COMMIT");
      return resposta;
    }
    const link = await client.query<{ ultima_sequencia: number }>(
      "SELECT ultima_sequencia FROM sincronizacoes_status WHERE conversa_id=$1 AND numero=$2 FOR UPDATE",
      [request.conversaId, request.numeroChamado],
    );
    const aplicar = request.sequencia > (link.rows[0]?.ultima_sequencia ?? 0);
    let chamado: Chamado;
    if (aplicar) {
      await client.query(
        `INSERT INTO sincronizacoes_status(conversa_id,numero,ultima_sequencia) VALUES($1,$2,$3)
         ON CONFLICT(conversa_id,numero) DO UPDATE SET ultima_sequencia=EXCLUDED.ultima_sequencia`,
        [request.conversaId, request.numeroChamado, request.sequencia],
      );
      const updated = await client.query<ChamadoRow>(
        `UPDATE chamados SET status=$3,atualizado_em=now(),resolvido_em=CASE WHEN $3='resolvido' THEN now() ELSE NULL END
         WHERE numero=$1 AND dono_id=$2 RETURNING ${ticketColumns}`,
        [request.numeroChamado, donoId, request.statusDesejado],
      );
      const row = updated.rows[0];
      if (!row) throw new ChamadoNaoEncontrado();
      chamado = toChamado(row);
    } else {
      chamado = toChamado(ownedRow);
    }
    const resposta = EscritaChamadoRespostaSchema.parse({
      recibo: {
        operacaoId: chave,
        resultado: aplicar ? "aplicada" : "superada",
        numeroChamado: request.numeroChamado,
      },
      chamado,
    });
    await client.query(
      "INSERT INTO idempotencia(chave,dono_id,tipo,hash_requisicao,resposta) VALUES($1,$2,'sincronizar_status',$3,$4::jsonb)",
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
