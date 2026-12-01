/** Mude esta versão sempre que um número da POLITICA mudar: o replay compara por ela. */
export const VERSAO_REGRAS = "m6-dominio-v1";

export type PrazoResposta =
  | { quantidade: number; unidade: "horas_corridas" }
  | { quantidade: number; unidade: "horas_uteis" }
  | { quantidade: number; unidade: "dias_uteis" };

/**
 * Números de política do Anexo A num único lugar. Calendário, segurança, duplicidade, fila de
 * mensagens e interface leem daqui, e os textos das regras abaixo são montados com eles.
 * Exemplo: "Alta passa a 2 horas" é trocar `alta.quantidade` para 2 e ajustar o teste.
 */
export const POLITICA = {
  prazoResposta: {
    critica: { quantidade: 1, unidade: "horas_corridas" },
    alta: { quantidade: 4, unidade: "horas_uteis" },
    media: { quantidade: 3, unidade: "dias_uteis" },
    baixa: { quantidade: 5, unidade: "dias_uteis" },
  },
  /** Segunda a sexta, no fuso abaixo, excluindo feriados configurados. */
  expediente: { fuso: "America/Sao_Paulo", abreHora: 8, fechaHora: 18 },
  /** Indicador de segurança abaixo deste valor transfere para um analista. */
  limiarSeguranca: 0.5,
  limiteMensagensSessao: 30,
  janelaReaberturaDias: 7,
  /** Perguntas com campo obrigatório faltando antes de oferecer um analista. */
  orcamentoPerguntas: 3,
} as const satisfies {
  prazoResposta: Record<"critica" | "alta" | "media" | "baixa", PrazoResposta>;
  expediente: { fuso: string; abreHora: number; fechaHora: number };
  limiarSeguranca: number;
  limiteMensagensSessao: number;
  janelaReaberturaDias: number;
  orcamentoPerguntas: number;
};

function plural(quantidade: number, singular: string, plural: string): string {
  return `${quantidade} ${quantidade === 1 ? singular : plural}`;
}

export function descreverPrazo(prazo: PrazoResposta): string {
  if (prazo.unidade === "horas_corridas")
    return plural(prazo.quantidade, "hora corrida", "horas corridas");
  if (prazo.unidade === "horas_uteis") return plural(prazo.quantidade, "hora útil", "horas úteis");
  return plural(prazo.quantidade, "dia útil", "dias úteis");
}

const decimal = new Intl.NumberFormat("pt-BR");
const { prazoResposta, expediente, limiarSeguranca, janelaReaberturaDias, orcamentoPerguntas } =
  POLITICA;
const janela = plural(janelaReaberturaDias, "dia", "dias");

export const REGRAS = {
  "abertura.obrigatorios": {
    nome: "Campos obrigatórios",
    texto:
      "Título, descrição, tipo, categoria, prioridade calculada e pessoas afetadas devem estar completos antes da confirmação.",
  },
  "abertura.pedido-explicito": {
    nome: "Pedido de abertura",
    texto:
      "Pedido explícito do funcionário para abrir, criar ou registrar um chamado inicia um rascunho; a escrita ainda exige confirmação da revisão exibida.",
  },
  "abertura.orcamento-perguntas": {
    nome: "Orçamento de perguntas",
    texto: `Depois de ${plural(orcamentoPerguntas, "pergunta", "perguntas")} com campo obrigatório faltando, o rascunho fica salvo sem envio e o funcionário recebe a oferta de falar com um analista; esgotar as perguntas não libera a criação.`,
  },
  "atualizacao.pedido-explicito": {
    nome: "Pedido de atualização",
    texto:
      "Pedido explícito para complementar ou reabrir um chamado inicia um rascunho do chamado em foco; a escrita ainda exige confirmação da revisão exibida.",
  },
  "consentimento.texto": {
    nome: "Confirmação por texto",
    texto:
      "Uma mensagem só confirma o rascunho quando o modelo identifica autorização direta, com trecho literal da mensagem atual do funcionário, para a revisão exibida; negação, adiamento, condição, pedido de edição, pergunta ou citação nunca autorizam.",
  },
  "prioridade.critica": {
    nome: "Prioridade crítica",
    texto: `Algo parado para uma equipe ou para a empresa recebe prioridade Crítica e primeira resposta em ${descreverPrazo(prazoResposta.critica)}.`,
  },
  "prioridade.alta": {
    nome: "Prioridade alta",
    texto: `Impede uma pessoa de trabalhar ou há compromisso no mesmo dia: prioridade Alta e resposta em ${descreverPrazo(prazoResposta.alta)}.`,
  },
  "prioridade.media": {
    nome: "Prioridade média",
    texto: `O problema atrapalha, mas há alternativa: prioridade Média e resposta em ${descreverPrazo(prazoResposta.media)}.`,
  },
  "prioridade.baixa": {
    nome: "Prioridade baixa",
    texto: `Pedidos e melhorias sem urgência recebem prioridade Baixa e resposta em ${descreverPrazo(prazoResposta.baixa)}.`,
  },
  "prazo.plantao": {
    nome: "Plantão crítico",
    texto:
      "A hora de resposta de um chamado Crítico corre continuamente, inclusive fora do expediente.",
  },
  "prazo.expediente": {
    nome: "Calendário útil",
    texto: `Horas e dias úteis contam de segunda a sexta, das ${expediente.abreHora}h às ${expediente.fechaHora}h, no fuso ${expediente.fuso}, excluindo feriados configurados.`,
  },
  "duplicidade.aberto": {
    nome: "Atualizar chamado aberto",
    texto:
      "O mesmo problema já aberto para o funcionário é atualizado após confirmação, sem criar outro chamado.",
  },
  "duplicidade.ambigua": {
    nome: "Esclarecer possível duplicidade",
    texto:
      "Quando há mais de um alvo possível, o funcionário identifica o chamado ou informa que é outro problema antes da abertura.",
  },
  // O id é estável porque vai para Registros de Decisão já gravados e para o replay; o número
  // vigente da janela é sempre o de POLITICA.janelaReaberturaDias, citado no texto.
  "reabertura.7-dias": {
    nome: "Reabrir chamado recente",
    texto: `O mesmo problema resolvido há até ${janela} pode ser reaberto após confirmação.`,
  },
  "reabertura.fora-janela": {
    nome: "Reabertura fora do prazo",
    texto: `O mesmo problema resolvido há mais de ${janela} não é reaberto; uma nova ocorrência exige novo rascunho e confirmação.`,
  },
  "privacidade.dono": {
    nome: "Isolamento por funcionário",
    texto:
      "Só os chamados do funcionário autenticado participam da decisão e podem aparecer na resposta.",
  },
  "transferencia.pedido-explicito": {
    nome: "Pedido de atendimento humano",
    texto:
      "O funcionário pode pedir diretamente um analista ou atendente; relatar um incidente ou citar esse pedido não equivale a solicitá-lo.",
  },
  "transferencia.vencido": {
    nome: "Chamado vencido",
    texto:
      "Um chamado em foco com prazo de resposta vencido é encaminhado ao Suporte N2; a previsão da fila começa no encaminhamento e preserva o prazo original.",
  },
  "transferencia.compromisso": {
    nome: "Compromisso antes do prazo",
    texto:
      "Se o compromisso informado ocorrer antes da resposta prevista, oferecer atendimento humano sem prometer solução antes do prazo.",
  },
  "transferencia.baixa-confianca": {
    nome: "Decisão sem segurança suficiente",
    texto: `Quando o indicador de segurança fica abaixo de ${decimal.format(limiarSeguranca)}, encaminhar a um analista com o contexto do caso e pausar o agent.`,
  },
  "escopo.fora-ti": {
    nome: "Assunto fora de TI",
    texto:
      "Pedidos claramente de RH, financeiro ou facilities são redirecionados ao setor responsável, sem abrir chamado de TI.",
  },
} satisfies Record<string, { nome: string; texto: string }>;

export type RegraId = keyof typeof REGRAS;

export function descreverRegra(id: RegraId): { id: RegraId; nome: string; texto: string } {
  return { id, ...REGRAS[id] };
}
