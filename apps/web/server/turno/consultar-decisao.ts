import { RegistroDeDecisaoSchema, type RegistroDeDecisao } from "@nexo/shared";
import { getWebPool } from "../infra/db";

/** A consulta parte do id da sessão, nunca de um dono enviado pelo cliente. */
export async function buscarRegistroDoDono(
  funcionarioId: string,
  turnoId: string,
): Promise<RegistroDeDecisao | null> {
  const result = await getWebPool().query(
    `
    SELECT e.dados->'registro' AS registro FROM eventos e
    JOIN conversas c ON c.id=e.conversa_id
    WHERE c.funcionario_id=$1 AND e.tipo='DecisaoRegistrada'
      AND e.dados->'registro'->>'turnoId'=$2
    ORDER BY e.id DESC LIMIT 1
  `,
    [funcionarioId, turnoId],
  );
  const registro = RegistroDeDecisaoSchema.safeParse(result.rows[0]?.registro);
  return registro.success ? registro.data : null;
}

/** O chamador autentica o papel de analista antes de consultar o histórico da fila. */
export async function buscarRegistroDoAnalista(turnoId: string): Promise<RegistroDeDecisao | null> {
  const result = await getWebPool().query(
    `
    SELECT dados->'registro' AS registro FROM eventos
    WHERE tipo='DecisaoRegistrada' AND dados->'registro'->>'turnoId'=$1
    ORDER BY id DESC LIMIT 1
  `,
    [turnoId],
  );
  const registro = RegistroDeDecisaoSchema.safeParse(result.rows[0]?.registro);
  return registro.success ? registro.data : null;
}
