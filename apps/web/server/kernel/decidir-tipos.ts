import type { CamposRascunho, Chamado, EstadoConversa, Operacao, Proposta } from "@nexo/shared";
import type { ChamadoCandidato } from "../domain/duplicidade";
import type { Prioridade } from "../domain/prioridade";
import type { RegraId } from "../domain/regras";
import type { CalendarioUtil } from "../domain/calendario";
import type { RespostaKernel } from "./respostas";

export type ContextoKernel = {
  donoId: string;
  agora: Date;
  prioridade: Prioridade | null;
  candidatos: readonly ChamadoCandidato[];
  operacaoId: string;
  proposta?: Proposta;
  camposPropostos?: CamposRascunho;
  operacaoDoRascunho?: { status: "pendente" | "aplicada" | "recusada"; revisao: number } | null;
  chamadoSelecionado?: Chamado | null;
  consultaAtual?: boolean;
  calendario: CalendarioUtil;
  respostaArtigo?: { artigoId: string; texto: string } | null;
  statusPendente?: boolean;
  indicadorSeguranca?: number | null;
  compromissoEm?: Date | null;
  prazoPrevistoEm?: Date | null;
};

export type Decisao = {
  estado: EstadoConversa;
  acao: "responder" | "rascunho" | "transferir" | "confirmar" | "rejeitar" | "pausado";
  /** Código e dados da resposta; o texto é redigido em `server/redacao/respostas.ts`. */
  resposta: RespostaKernel;
  regras: RegraId[];
  operacao: Operacao | null;
};
