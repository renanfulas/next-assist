import { OperacaoSchema, type Operacao } from "@nexo/shared";
import { z } from "zod";
import { getWebPool } from "../infra/db";
import { notificarConversa } from "./sinais";

type Consulta = { query: (sql: string, values: unknown[]) => Promise<unknown> };

export const OperacaoRowSchema = z.object({
  id: z.string().uuid(),
  conversa_id: z.string(),
  turno_id: z.string().nullable(),
  tipo: OperacaoSchema.shape.tipo,
  dono_id: z.string(),
  payload: z.record(z.string(), z.unknown()),
  status: z.string(),
  rascunho_id: z.string().nullable(),
  revisao: z.number().int().nullable(),
  sequencia: z.number().int().nullable(),
  recibo: z.unknown().nullable(),
});
export type OperacaoRow = z.infer<typeof OperacaoRowSchema>;

export const COLUNAS_OPERACAO =
  "id,conversa_id,turno_id,tipo,dono_id,payload,status,rascunho_id,revisao,sequencia,recibo";

export function operacaoDaLinha(row: OperacaoRow): Operacao {
  return OperacaoSchema.parse({
    operacaoId: row.id,
    conversaId: row.conversa_id,
    rascunhoId: row.rascunho_id,
    revisao: row.revisao,
    sequencia: row.sequencia,
    tipo: row.tipo,
    donoId: row.dono_id,
    payload: row.payload,
  });
}

/** Acrescenta um evento à linha do tempo da conversa. */
export async function evento(
  client: Consulta,
  conversaId: string,
  versao: number,
  tipo: string,
  dados: Record<string, unknown>,
  ator: Record<string, unknown>,
): Promise<void> {
  await client.query(
    "INSERT INTO eventos(conversa_id,versao,tipo,dados,ator) VALUES ($1,$2,$3,$4,$5)",
    [conversaId, versao, tipo, dados, ator],
  );
}

/** Etiqueta de progresso visível enquanto o turno ainda não decidiu. */
export async function registrarProgresso(
  conversaId: string,
  versao: number,
  turnoId: string,
  etapa: string,
  resumo: string,
): Promise<void> {
  await evento(
    getWebPool(),
    conversaId,
    versao,
    "ProgressoRegistrado",
    { turnoId, etapa, resumo },
    { papel: "sistema" },
  );
  notificarConversa(conversaId);
}
