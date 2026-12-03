import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type { AtualizarChamadoRequest } from "@nexo/shared";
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

export async function atualizarChamadoIdempotente(
  pool: Pool,
  chave: string,
  numero: string,
  donoId: string,
  request: AtualizarChamadoRequest,
): Promise<EscritaChamadoResposta> {
  const hash = createHash("sha256")
    .update(JSON.stringify({ numero, texto: request.texto }))
    .digest("hex");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [chave]);
    const owned = await client.query("SELECT 1 FROM chamados WHERE numero = $1 AND dono_id = $2", [
      numero,
      donoId,
    ]);
    if (owned.rowCount === 0) throw new ChamadoNaoEncontrado();
    const previous = await buscarIdempotencia(client, chave);
    const existing = previous.rows[0];
    if (existing) {
      if (
        existing.dono_id !== donoId ||
        existing.tipo !== "atualizar_chamado" ||
        existing.hash_requisicao !== hash
      ) {
        throw new ChaveEmConflito();
      }
      const resposta = EscritaChamadoRespostaSchema.parse(existing.resposta);
      await client.query("COMMIT");
      return resposta;
    }

    const updated = await client.query<ChamadoRow>(
      `UPDATE chamados SET atualizado_em = now()
       WHERE numero = $1 AND dono_id = $2
       RETURNING ${ticketColumns}`,
      [numero, donoId],
    );
    const row = updated.rows[0];
    if (!row) throw new ChamadoNaoEncontrado();
    await client.query("INSERT INTO atualizacoes(numero, autor, texto) VALUES ($1, $2, $3)", [
      numero,
      donoId,
      request.texto,
    ]);
    const chamado = toChamado(row);
    const resposta: EscritaChamadoResposta = {
      recibo: { operacaoId: chave, resultado: "aplicada", numeroChamado: numero },
      chamado,
    };
    EscritaChamadoRespostaSchema.parse(resposta);
    await client.query(
      "INSERT INTO idempotencia(chave, dono_id, tipo, hash_requisicao, resposta) VALUES ($1, $2, $3, $4, $5::jsonb)",
      [chave, donoId, "atualizar_chamado", hash, JSON.stringify(resposta)],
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
