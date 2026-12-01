export const VERSAO_REGRAS = "m6-dominio-v1";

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
  "atualizacao.pedido-explicito": {
    nome: "Pedido de atualização",
    texto:
      "Pedido explícito para complementar ou reabrir um chamado inicia um rascunho do chamado em foco; a escrita ainda exige confirmação da revisão exibida.",
  },
  "prioridade.critica": {
    nome: "Prioridade crítica",
    texto:
      "Algo parado para uma equipe ou para a empresa recebe prioridade Crítica e primeira resposta em 1 hora corrida.",
  },
  "prioridade.alta": {
    nome: "Prioridade alta",
    texto:
      "Impede uma pessoa de trabalhar ou há compromisso no mesmo dia: prioridade Alta e resposta em 4 horas úteis.",
  },
  "prioridade.media": {
    nome: "Prioridade média",
    texto: "O problema atrapalha, mas há alternativa: prioridade Média e resposta em 3 dias úteis.",
  },
  "prioridade.baixa": {
    nome: "Prioridade baixa",
    texto: "Pedidos e melhorias sem urgência recebem prioridade Baixa e resposta em 5 dias úteis.",
  },
  "prazo.plantao": {
    nome: "Plantão crítico",
    texto:
      "A hora de resposta de um chamado Crítico corre continuamente, inclusive fora do expediente.",
  },
  "prazo.expediente": {
    nome: "Calendário útil",
    texto:
      "Horas e dias úteis contam de segunda a sexta, das 8h às 18h, no fuso America/Sao_Paulo, excluindo feriados configurados.",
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
  "reabertura.7-dias": {
    nome: "Reabrir chamado recente",
    texto: "O mesmo problema resolvido há até 7 dias pode ser reaberto após confirmação.",
  },
  "reabertura.fora-janela": {
    nome: "Reabertura fora do prazo",
    texto:
      "O mesmo problema resolvido há mais de 7 dias não é reaberto; uma nova ocorrência exige novo rascunho e confirmação.",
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
    texto:
      "Quando o indicador de segurança fica abaixo de 0,5, encaminhar a um analista com o contexto do caso e pausar o agent.",
  },
  "escopo.fora-ti": {
    nome: "Assunto fora de TI",
    texto:
      "Pedidos claramente de RH, financeiro ou facilities são redirecionados ao setor responsável, sem abrir chamado de TI.",
  },
} as const;

export type RegraId = keyof typeof REGRAS;

export function descreverRegra(id: RegraId): { id: RegraId; nome: string; texto: string } {
  return { id, ...REGRAS[id] };
}
