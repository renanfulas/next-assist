import type { Entrada, EstadoConversa, Operacao, Proposta, Rascunho, Recibo } from "./index.js";

const conversaId = "conversa-bruno";
const operacaoId = "123e4567-e89b-42d3-a456-426614174000";

export const confirmacaoDupla = {
  entradas: [
    {
      tipo: "confirmar_rascunho",
      conversaId,
      clienteId: "123e4567-e89b-42d3-a456-426614174001",
      rascunhoId: "rascunho-vpn",
      revisao: 2,
    },
    {
      tipo: "confirmar_rascunho",
      conversaId,
      clienteId: "123e4567-e89b-42d3-a456-426614174002",
      rascunhoId: "rascunho-vpn",
      revisao: 2,
    },
  ] satisfies Entrada[],
  operacao: {
    operacaoId,
    conversaId,
    rascunhoId: "rascunho-vpn",
    revisao: 2,
    sequencia: null,
    tipo: "criar_chamado",
    donoId: "bruno",
    payload: { titulo: "VPN indisponível" },
  } satisfies Operacao,
};

export const reciboPerdido = {
  mesmaChave: operacaoId,
  primeiro: { operacaoId, resultado: "aplicada", numeroChamado: "INC-20311" } satisfies Recibo,
  repeticao: { operacaoId, resultado: "aplicada", numeroChamado: "INC-20311" } satisfies Recibo,
};

export const transferenciaSemChamado = {
  entrada: {
    tipo: "pedir_analista",
    conversaId,
    clienteId: "123e4567-e89b-42d3-a456-426614174003",
  } satisfies Entrada,
  estado: {
    conversaId,
    versao: 4,
    estado: "aguardando_analista",
    funcionarioId: "bruno",
    analistaResponsavel: null,
    rascunho: null,
  } satisfies EstadoConversa,
  resumo: "Funcionário pediu atendimento humano",
  numeroChamado: null,
};

export const disputaAnalistas = {
  versaoEsperada: 4,
  vencedor: {
    conversaId,
    versao: 5,
    estado: "analista_atendendo",
    funcionarioId: "bruno",
    analistaResponsavel: "analista-rafael",
    rascunho: null,
  } satisfies EstadoConversa,
  perdedor: { codigo: "VERSAO_CONFLITANTE", versaoAtual: 5, statusHttp: 409 },
};

const evidencia = {
  mensagemId: "mensagem-atual",
  autor: "funcionario",
  trecho: "Pode criar",
} as const;
const entendeu = {
  intencao: "confirmar",
  resumo: "Resposta sobre rascunho",
  dados: [],
  incertos: [],
};
const sinais = { confianca: 0.9, motivo: "Texto direto" };

export const consentimentoPorTexto = {
  afirmativo: {
    entendeu,
    descartes: [],
    sinais,
    acao: "confirmar_rascunho",
    consentimento: { rascunhoId: "rascunho-vpn", revisao: 2, evidencia },
  } satisfies Proposta,
  negado: { texto: "Não pode criar ainda", acaoEsperada: "responder" },
  citado: {
    texto: "O analista disse ‘pode criar’, mas eu não autorizei",
    acaoEsperada: "responder",
  },
  notaAnalista: { autor: "analista", texto: "Pode criar", acaoEsperada: "responder" },
  edicao: {
    texto: "Pode criar, mas troca o título",
    acaoEsperada: "propor_rascunho",
    novaRevisao: 3,
  },
};

export const statusForaDeOrdem = {
  segunda: {
    operacaoId: "123e4567-e89b-42d3-a456-426614174004",
    conversaId,
    rascunhoId: null,
    revisao: null,
    sequencia: 2,
    tipo: "sincronizar_status",
    donoId: "bruno",
    payload: { numeroChamado: "INC-20311", statusDesejado: "em_andamento" },
  } satisfies Operacao,
  primeira: {
    operacaoId: "123e4567-e89b-42d3-a456-426614174005",
    conversaId,
    rascunhoId: null,
    revisao: null,
    sequencia: 1,
    tipo: "sincronizar_status",
    donoId: "bruno",
    payload: { numeroChamado: "INC-20311", statusDesejado: "aguardando_analista" },
  } satisfies Operacao,
  primeiroRecibo: {
    operacaoId: "123e4567-e89b-42d3-a456-426614174004",
    resultado: "aplicada",
    numeroChamado: "INC-20311",
  } satisfies Recibo,
  reciboSuperado: {
    operacaoId: "123e4567-e89b-42d3-a456-426614174005",
    resultado: "superada",
    numeroChamado: "INC-20311",
  } satisfies Recibo,
};

/** Rascunho tipado: campos editáveis pelo funcionário e campos calculados pelo servidor. */
export const rascunhoTipado = {
  rascunho: {
    id: "rascunho-vpn",
    revisao: 2,
    campos: {
      titulo: "VPN indisponível",
      descricao: "Erro 809 no Windows 11 desde ontem.",
      tipo: "INC",
      categoria: "Rede e VPN",
      afetados: "pessoa",
      impacto: "pessoa",
      urgencia: "parado",
      prioridade: "alta",
      acaoAlvo: "criar_chamado",
      criadoEm: "2026-11-30T13:00:00.000Z",
      perguntasFeitas: 1,
    },
  } satisfies Rascunho,
  edicao: {
    tipo: "editar_rascunho",
    conversaId,
    clienteId: "123e4567-e89b-42d3-a456-426614174006",
    rascunhoId: "rascunho-vpn",
    revisaoEsperada: 2,
    campos: { titulo: "VPN falha com erro 809" },
  } satisfies Entrada,
  /** Campo calculado não é editável: o contrato descarta antes de chegar ao kernel. */
  edicaoComCampoCalculado: { prioridade: "critica", titulo: "VPN parada" },
  categoriaInvalida: { categoria: "Impressora" },
};
