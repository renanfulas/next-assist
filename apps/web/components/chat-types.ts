import type { Entrada } from "@nexo/shared";

export type ChatEntry = Entrada;

export type ChatMessage = {
  id: string;
  autor: "funcionario" | "assistente";
  texto: string;
  progresso?: string[] | undefined;
  pergunta?: string | undefined;
  respostasRapidas?: Array<{ id: string; texto: string }> | undefined;
  respostaSelecionada?: string | undefined;
  decisao?: DecisionView | undefined;
};

export type DecisionView = {
  turnoId: string;
  resumo: string | null;
  consultou: string[];
  descartes: Array<{ oQue: string; motivo: string }>;
  proposta: string | null;
  autorizacao: string | null;
  regras: Array<{ id: string; nome: string; texto: string }>;
  correcoes: Array<{ proposto: string; aplicado: string; regra: string }>;
  confianca: number | null;
  operacoes: Array<{ tipo: string; id: string }>;
  recibos: Array<{ numeroChamado: string | null; resultado: string }>;
  versoes: { contrato: string; regras: string; prompt: string | null; modelo: string | null };
};

export type DraftView = {
  id: string;
  revisao: number;
  tipo: "Novo chamado" | "Atualização" | "Reabertura";
  titulo: string;
  descricao: string;
  categoria: string;
  prioridade: string;
  prazoResposta: string;
  afetados: string;
  estado: "aguardando_confirmacao" | "verificando" | "enviado" | "erro";
  numeroChamado?: string | undefined;
  erro?: string | undefined;
};

export type ChatSnapshot = {
  conversaId: string;
  funcionario: { nome: string; email: string; iniciais: string };
  mensagens: ChatMessage[];
  rascunho: DraftView | null;
  contagem: { usadas: number; limite: number };
  assistenteOnline: boolean;
  proximoCursor?: number | undefined;
  carregando?: boolean | undefined;
  erro?: string | undefined;
};

export function entradaDeConfirmacao(conversaId: string, rascunho: DraftView, clienteId: string): ChatEntry {
  return {
    tipo: "confirmar_rascunho",
    conversaId,
    clienteId,
    rascunhoId: rascunho.id,
    revisao: rascunho.revisao,
  };
}
