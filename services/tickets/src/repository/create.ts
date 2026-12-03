import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type { CriarChamadoRequest } from "@nexo/shared";
import { EscritaChamadoRespostaSchema } from "@nexo/shared";
import {
  ChaveEmConflito,
  buscarIdempotencia,
  inserirChamado,
  type EscritaChamadoResposta,
} from "./shared.js";

export async function criarChamadoIdempotente(
  pool: Pool,
  chave: string,
  request: CriarChamadoRequest,
): Promise<{ resposta: EscritaChamadoResposta; nova: boolean }> {
  const hash = createHash("sha256").update(JSON.stringify(request)).digest("hex");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serializa somente concorrentes da mesma chave, inclusive em conexões distintas.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [chave]);
    const previous = await buscarIdempotencia(client, chave);
    const existing = previous.rows[0];
    if (existing) {
      if (
        existing.dono_id !== request.donoId ||
        existing.tipo !== "criar_chamado" ||
        existing.hash_requisicao !== hash
      ) {
        throw new ChaveEmConflito();
      }
      const resposta = EscritaChamadoRespostaSchema.parse(existing.resposta);
      await client.query("COMMIT");
      return { resposta, nova: false };
    }

    const chamado = await inserirChamado(client, request);
    const resposta: EscritaChamadoResposta = {
      recibo: { operacaoId: chave, resultado: "aplicada", numeroChamado: chamado.numero },
      chamado,
    };
    EscritaChamadoRespostaSchema.parse(resposta);
    await client.query(
      "INSERT INTO idempotencia(chave, dono_id, tipo, hash_requisicao, resposta) VALUES ($1, $2, $3, $4, $5::jsonb)",
      [chave, request.donoId, "criar_chamado", hash, JSON.stringify(resposta)],
    );
    await client.query("COMMIT");
    return { resposta, nova: true };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
