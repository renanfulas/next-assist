import { calcularPrazo, FUSO_ATENDIMENTO, type CalendarioUtil } from "./calendario";
import { classificarPrioridade, type Impacto, type Urgencia } from "./prioridade";
import { descreverRegra } from "./regras";

export type ContextoContrafactual = {
  impacto: Impacto | null;
  urgencia: Urgencia | null;
  inicio: Date;
  calendario: CalendarioUtil;
};

export type Contrafactual = { se: string; entao: string };

const horarioLocal = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO_ATENDIMENTO,
  dateStyle: "short",
  timeStyle: "short",
});

const URGENCIAS_ALTERNATIVAS: Record<Urgencia, Array<{ valor: Urgencia; descricao: string }>> = {
  parado: [
    {
      valor: "com_alternativa",
      descricao: "Se houvesse uma alternativa para continuar trabalhando",
    },
  ],
  compromisso_hoje: [
    { valor: "com_alternativa", descricao: "Se o compromisso de hoje tivesse uma alternativa" },
  ],
  com_alternativa: [
    { valor: "parado", descricao: "Se o trabalho parasse completamente" },
    { valor: "sem_urgencia", descricao: "Se o pedido pudesse esperar sem impacto no trabalho" },
  ],
  sem_urgencia: [
    {
      valor: "com_alternativa",
      descricao: "Se passasse a atrapalhar o trabalho, mesmo com alternativa",
    },
  ],
};

/** Mostra mudanças em uma dimensão da matriz; nunca altera a prioridade do caso real. */
export function contrafactuaisPrioridade(contexto: ContextoContrafactual): Contrafactual[] {
  const { impacto, urgencia, inicio, calendario } = contexto;
  if (!impacto || !urgencia) return [];
  if (!Number.isFinite(inicio.getTime())) throw new Error("Instante inválido.");
  const prioridadeAtual = classificarPrioridade(impacto, urgencia).prioridade;
  const impactoAlternativo: Impacto = impacto === "pessoa" ? "equipe" : "pessoa";
  const urgenciasAlternativas = URGENCIAS_ALTERNATIVAS[urgencia];
  const variantes = [
    {
      impacto: impactoAlternativo,
      urgencia,
      se:
        impactoAlternativo === "equipe"
          ? "Se uma equipe inteira fosse afetada"
          : "Se apenas uma pessoa fosse afetada",
    },
    ...urgenciasAlternativas.map((alternativa) => ({
      impacto,
      urgencia: alternativa.valor,
      se: alternativa.descricao,
    })),
  ];
  const prioridadesMostradas = new Set([prioridadeAtual]);
  const resultado: Contrafactual[] = [];
  for (const variante of variantes) {
    const classificacao = classificarPrioridade(variante.impacto, variante.urgencia);
    if (prioridadesMostradas.has(classificacao.prioridade)) continue;
    prioridadesMostradas.add(classificacao.prioridade);
    const prazo = calcularPrazo(classificacao.prioridade, inicio, calendario);
    resultado.push({
      se: variante.se,
      entao: `${descreverRegra(classificacao.regraId).nome}; primeira resposta até ${horarioLocal.format(prazo.venceEm)}.`,
    });
  }
  return resultado;
}
