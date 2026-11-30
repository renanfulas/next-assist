import type { Entrada } from "@nexo/shared";

export type ChatEntry = Entrada;

export type ChatMessage = {
  id: string;
  autor: "funcionario" | "assistente";
  texto: string;
  progresso?: string[];
  pergunta?: string;
  respostasRapidas?: Array<{ id: string; texto: string }>;
  respostaSelecionada?: string;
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
  numeroChamado?: string;
  erro?: string;
};

export type ChatSnapshot = {
  conversaId: string;
  funcionario: { nome: string; email: string; iniciais: string };
  mensagens: ChatMessage[];
  rascunho: DraftView | null;
  contagem: { usadas: number; limite: number };
  assistenteOnline: boolean;
  carregando?: boolean;
  erro?: string;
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
