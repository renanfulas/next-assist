import type { PoolClient } from "pg";
import type { Chamado, CriarChamadoRequest, Recibo } from "@nexo/shared";

export type EscritaChamadoResposta = { recibo: Recibo; chamado: Chamado };

export type ChamadoRow = {
  numero: string;
  tipo: "INC" | "REQ";
  dono_id: string;
  titulo: string;
  descricao: string;
  categoria: Chamado["categoria"];
  prioridade: Chamado["prioridade"];
  afetados: Chamado["afetados"];
  status: Chamado["status"];
  aberto_em: Date;
  atualizado_em: Date;
  resolvido_em: Date | null;
  prazo_resposta_em: Date | null;
};

export type IdempotenciaRow = {
  dono_id: string;
  tipo: string;
  hash_requisicao: string;
  resposta: unknown;
};

export class ChaveEmConflito extends Error {
  constructor() {
    super("A chave de idempotência já representa outra operação.");
  }
}

export class ChamadoNaoEncontrado extends Error {
  constructor() {
    super("Chamado não encontrado.");
  }
}

export class ReaberturaRecusada extends Error {
  constructor(
    public readonly codigo:
      | "CHAMADO_NAO_RESOLVIDO"
      | "PRAZO_REABERTURA_ENCERRADO"
      | "DATA_RESOLUCAO_INVALIDA",
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export function toChamado(row: ChamadoRow): Chamado {
  return {
    numero: row.numero,
    tipo: row.tipo,
    donoId: row.dono_id,
    titulo: row.titulo,
    descricao: row.descricao,
    categoria: row.categoria,
    prioridade: row.prioridade,
    afetados: row.afetados,
    status: row.status,
    abertoEm: row.aberto_em.toISOString(),
    atualizadoEm: row.atualizado_em.toISOString(),
    resolvidoEm: row.resolvido_em?.toISOString() ?? null,
    prazoRespostaEm: row.prazo_resposta_em?.toISOString() ?? null,
  };
}

export const ticketColumns =
  "numero, tipo, dono_id, titulo, descricao, categoria, prioridade, afetados, status, aberto_em, atualizado_em, resolvido_em, prazo_resposta_em";

export async function inserirChamado(
  client: PoolClient,
  request: CriarChamadoRequest,
): Promise<Chamado> {
  const result = await client.query<ChamadoRow>(
    `INSERT INTO chamados (numero, tipo, dono_id, titulo, descricao, categoria, prioridade, afetados, status, aberto_em, atualizado_em, prazo_resposta_em)
     VALUES ($1 || '-' || lpad(nextval('chamados_numero_seq')::text, 5, '0'), $1, $2, $3, $4, $5, $6, $7, 'aberto', now(), now(), NULL)
     RETURNING ${ticketColumns}`,
    [
      request.tipo,
      request.donoId,
      request.titulo,
      request.descricao,
      request.categoria,
      request.prioridade,
      request.afetados,
    ],
  );
  const row = result.rows[0];
  if (!row) throw new Error("PostgreSQL não retornou o chamado criado.");
  return toChamado(row);
}

export async function buscarIdempotencia(client: PoolClient, chave: string) {
  return client.query<IdempotenciaRow>(
    "SELECT dono_id, tipo, hash_requisicao, resposta FROM idempotencia WHERE chave = $1 FOR UPDATE",
    [chave],
  );
}
