import { randomUUID } from "node:crypto";
import { EntradaSchema, type Entrada } from "@nexo/shared";
import { z } from "zod";
import { POLITICA } from "../domain/regras";
import { getWebPool } from "../infra/db";
import type { UsuarioSessao } from "../infra/sessoes";
import { notificarConversa } from "./sinais";

export type ReservaTurno = { turnoId: string; novo: boolean };

export async function reservarTurno(
  entrada: Entrada,
  usuario: UsuarioSessao,
  sessaoId: string,
): Promise<ReservaTurno | "limite" | "nao_encontrada"> {
  const validada = EntradaSchema.parse(entrada);
  const client = await getWebPool().connect();
  try {
    await client.query("BEGIN");
    const conversa = await client.query(
      "SELECT id FROM conversas WHERE id=$1 AND funcionario_id=$2",
      [validada.conversaId, usuario.id],
    );
    if (conversa.rowCount === 0) {
      await client.query("ROLLBACK");
      return "nao_encontrada";
    }
    const id = randomUUID();
    const inserted = await client.query(
      "INSERT INTO turnos(id,conversa_id,cliente_id,entrada,status) VALUES($1,$2,$3,$4,'pendente') ON CONFLICT(conversa_id,cliente_id) DO NOTHING RETURNING id",
      [id, entrada.conversaId, entrada.clienteId, entrada],
    );
    if (inserted.rowCount === 0) {
      const existing = await client.query(
        "SELECT id FROM turnos WHERE conversa_id=$1 AND cliente_id=$2",
        [entrada.conversaId, entrada.clienteId],
      );
      await client.query("COMMIT");
      return { turnoId: z.string().parse(existing.rows[0]?.id), novo: false };
    }
    if (entrada.tipo === "mensagem") {
      const count = await client.query(
        "UPDATE sessoes SET mensagens=mensagens+1 WHERE id=$1 AND usuario_id=$2 AND mensagens<$3 RETURNING mensagens",
        [sessaoId, usuario.id, POLITICA.limiteMensagensSessao],
      );
      if (count.rowCount === 0) {
        await client.query("ROLLBACK");
        return "limite";
      }
    }
    await client.query("COMMIT");
    notificarConversa(entrada.conversaId);
    return { turnoId: id, novo: true };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
