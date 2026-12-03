import type { Entrada } from "@nexo/shared";

export type ChatEntry = Entrada;

export type ChatMessage = {
  id: string;
  autor: "funcionario" | "assistente" | "analista" | "sistema";
  texto: string;
  clienteId?: string | undefined;
  progresso?: string[] | undefined;
  pergunta?: string | undefined;
  respostasRapidas?: Array<{ id: string; texto: string }> | undefined;
  respostaSelecionada?: string | undefined;
  decisao?: DecisionView | undefined;
};

export type EvidenceView = {
  mensagemId: string;
  campo: string;
  trecho: string;
  verificada: boolean;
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
  seguranca?:
    | { valor: number; componentes: Array<{ rotulo: string; delta: number }> }
    | null
    | undefined;
  contrafactuais?: Array<{ se: string; entao: string }> | undefined;
  evidencias?: EvidenceView[] | undefined;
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
  confirmavel: boolean;
  estado: "aguardando_confirmacao" | "verificando" | "enviado" | "erro";
  numeroChamado?: string | undefined;
  erro?: string | undefined;
};

export type TicketSummaryView = {
  numero: string;
  titulo: string;
  status: string;
  statusCor: "azul" | "amarelo" | "verde" | "cinza";
  dataResumo: string;
};

export type TicketDetailView = {
  numero: string;
  titulo: string;
  descricao: string;
  categoria: string;
  prioridade: string;
  status: string;
  statusCor: TicketSummaryView["statusCor"];
  abertoEm: string;
  ultimaAtualizacaoEm: string;
  prazoOriginalEm: string | null;
  prazoOriginalTexto: string;
  vencido: boolean;
  explicacaoAtraso: string | null;
  previsaoAtendimentoEm: string | null;
  encaminhadoN2: boolean;
};

export type TicketConsultationView = {
  estado: "pronto" | "carregando" | "erro";
  chamados: TicketSummaryView[];
  atualizadoEm: string | null;
  origem: "atual" | "cache" | null;
  mensagem?: string | undefined;
};

export type ChatSnapshot = {
  conversaId: string;
  funcionario: { nome: string; email: string; iniciais: string };
  mensagens: ChatMessage[];
  rascunho: DraftView | null;
  consulta?: TicketConsultationView | undefined;
  chamadoSelecionado?: TicketDetailView | null | undefined;
  transferencia?:
    | { nivel: "N1" | "N2"; previsaoEm: string | null; motivo: string }
    | null
    | undefined;
  contagem: { usadas: number; limite: number };
  assistenteOnline: boolean;
  progressoAtual?: string[] | undefined;
  proximoCursor?: number | undefined;
  carregando?: boolean | undefined;
  erro?: string | undefined;
};

export function entradaDeConfirmacao(
  conversaId: string,
  rascunho: DraftView,
  clienteId: string,
): ChatEntry {
  return {
    tipo: "confirmar_rascunho",
    conversaId,
    clienteId,
    rascunhoId: rascunho.id,
    revisao: rascunho.revisao,
  };
}
