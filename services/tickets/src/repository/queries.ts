import type { Pool } from "pg";
import type { Chamado } from "@nexo/shared";
import { type ChamadoRow, ticketColumns, toChamado } from "./shared.js";

export async function verificarBanco(pool: Pool): Promise<void> {
  await pool.query("SELECT prazo_resposta_em FROM chamados LIMIT 0");
  await pool.query("SELECT ultima_sequencia FROM sincronizacoes_status LIMIT 0");
  await pool.query("SELECT last_value FROM chamados_numero_seq");
}

export async function listarChamados(pool: Pool, donoId: string): Promise<Chamado[]> {
  const result = await pool.query<ChamadoRow>(
    `SELECT ${ticketColumns} FROM chamados WHERE dono_id = $1 ORDER BY atualizado_em DESC, numero DESC`,
    [donoId],
  );
  return result.rows.map(toChamado);
}

export async function obterChamado(
  pool: Pool,
  numero: string,
  donoId: string,
): Promise<Chamado | null> {
  const result = await pool.query<ChamadoRow>(
    `SELECT ${ticketColumns} FROM chamados WHERE numero = $1 AND dono_id = $2`,
    [numero, donoId],
  );
  const row = result.rows[0];
  return row ? toChamado(row) : null;
}
