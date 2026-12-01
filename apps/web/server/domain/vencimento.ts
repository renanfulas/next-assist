import { calcularPrazo, FUSO_ATENDIMENTO, type CalendarioUtil } from "./calendario";
import type { Prioridade } from "./prioridade";
import type { RegraId } from "./regras";
import type { Chamado } from "@nexo/shared";

export type DadosPrazoChamado = {
  prioridade: Prioridade;
  abertoEm: Date;
  prazoOriginalEm: Date | null;
  primeiraRespostaEm: Date | null;
  ultimaAtualizacaoEm: Date | null;
  agora: Date;
  calendario: CalendarioUtil;
};

export type SituacaoPrazoChamado = {
  prazoOriginalEm: Date;
  prazoAtualEm: Date;
  basePrazoAtualEm: Date;
  vencido: boolean;
  prazoOriginalVencido: boolean;
  regraIds: RegraId[];
};

type ChamadoComPrazo = Pick<
  Chamado,
  "prioridade" | "status" | "abertoEm" | "atualizadoEm" | "prazoRespostaEm"
>;

const formatador = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO_ATENDIMENTO,
  dateStyle: "short",
  timeStyle: "short",
});

function exigirInstante(instante: Date): void {
  if (!Number.isFinite(instante.getTime())) throw new Error("Instante inválido.");
}

/** Uma atualização interna não reinicia a janela da primeira resposta. */
export function avaliarPrazoChamado(dados: DadosPrazoChamado): SituacaoPrazoChamado {
  const {
    prioridade,
    abertoEm,
    prazoOriginalEm,
    primeiraRespostaEm,
    ultimaAtualizacaoEm,
    agora,
    calendario,
  } = dados;
  for (const instante of [
    abertoEm,
    prazoOriginalEm,
    primeiraRespostaEm,
    ultimaAtualizacaoEm,
    agora,
  ]) {
    if (instante) exigirInstante(instante);
  }
  const original = prazoOriginalEm ?? calcularPrazo(prioridade, abertoEm, calendario).venceEm;
  const baseAtual = primeiraRespostaEm
    ? ultimaAtualizacaoEm && ultimaAtualizacaoEm > primeiraRespostaEm
      ? ultimaAtualizacaoEm
      : primeiraRespostaEm
    : abertoEm;
  const prazoAtual = primeiraRespostaEm
    ? calcularPrazo(prioridade, baseAtual, calendario).venceEm
    : original;
  const vencido = agora >= prazoAtual;
  return {
    prazoOriginalEm: new Date(original.getTime()),
    prazoAtualEm: new Date(prazoAtual.getTime()),
    basePrazoAtualEm: new Date(baseAtual.getTime()),
    vencido,
    prazoOriginalVencido: agora >= original,
    regraIds: vencido ? ["transferencia.vencido"] : [],
  };
}

/** A previsão começa no encaminhamento, nunca na abertura do chamado. */
export function calcularPrevisaoTransferencia(
  prioridade: Prioridade | null,
  transferidoEm: Date,
  calendario: CalendarioUtil,
): Date | null {
  exigirInstante(transferidoEm);
  if (!prioridade) return null;
  return calcularPrazo(prioridade, transferidoEm, calendario).venceEm;
}

/** A API atual do legado não distingue uma resposta humana de atualização interna. */
export function avaliarVencimento({
  chamado,
  agora,
  calendario,
}: {
  chamado: ChamadoComPrazo;
  agora: Date;
  calendario: CalendarioUtil;
}): SituacaoPrazoChamado & { explicacao: string } {
  const situacao = avaliarPrazoChamado({
    prioridade: chamado.prioridade,
    abertoEm: new Date(chamado.abertoEm),
    prazoOriginalEm: chamado.prazoRespostaEm ? new Date(chamado.prazoRespostaEm) : null,
    primeiraRespostaEm: null,
    ultimaAtualizacaoEm: new Date(chamado.atualizadoEm),
    agora,
    calendario,
  });
  const data = formatador.format(situacao.prazoOriginalEm);
  const resolvido = chamado.status === "resolvido";
  return {
    ...situacao,
    vencido: !resolvido && situacao.vencido,
    regraIds: !resolvido ? situacao.regraIds : [],
    explicacao: resolvido
      ? `Este chamado foi resolvido. O prazo original de resposta era ${data}.`
      : situacao.vencido
        ? `O prazo original de resposta venceu em ${data}.`
        : `O prazo de resposta deste chamado é ${data}.`,
  };
}

export function preverAtendimento({
  prioridade,
  transferidoEm,
  calendario,
}: {
  prioridade: Prioridade | null;
  transferidoEm: Date;
  calendario: CalendarioUtil;
}): Date | null {
  return calcularPrevisaoTransferencia(prioridade, transferidoEm, calendario);
}

export function compromissoAntecedePrazo(compromissoEm: Date, prazoEm: Date): boolean {
  exigirInstante(compromissoEm);
  exigirInstante(prazoEm);
  return compromissoEm < prazoEm;
}

/** Oferece ajuda humana para um compromisso futuro que antecede a resposta prevista. */
export function avaliarCompromisso({
  compromissoEm,
  prazoPrevistoEm,
  agora,
}: {
  compromissoEm: Date | null;
  prazoPrevistoEm: Date | null;
  agora: Date;
}): { oferecerTransferencia: boolean; regraIds: RegraId[]; motivo: string | null } {
  exigirInstante(agora);
  if (!compromissoEm || !prazoPrevistoEm)
    return { oferecerTransferencia: false, regraIds: [], motivo: null };
  exigirInstante(compromissoEm);
  exigirInstante(prazoPrevistoEm);
  if (compromissoEm <= agora || !compromissoAntecedePrazo(compromissoEm, prazoPrevistoEm)) {
    return { oferecerTransferencia: false, regraIds: [], motivo: null };
  }
  return {
    oferecerTransferencia: true,
    regraIds: ["transferencia.compromisso"],
    motivo:
      "O compromisso informado acontece antes da resposta prevista; oferecer atendimento humano.",
  };
}
