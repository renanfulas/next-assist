import type { ConsoleConversa, ConsoleItem } from "./console-client";

const agora = "2026-11-30T13:05:00.000Z";

export const conversaExemplo: ConsoleConversa = {
  id: "conversa-ana", versao: 4, estado: "aguardando_analista", funcionario: { nome: "Ana Souza", area: "Financeiro", iniciais: "AS" },
  analistaResponsavel: null, transferencia: { nivel: "N2", motivo: "Chamado vencido", previsaoEm: "2026-11-30T15:05:00.000Z" },
  chamadoFoco: "INC-20311",
  mensagens: [
    { id: "1", autor: "funcionario", texto: "Qual o status do meu chamado?", criadoEm: "2026-11-30T13:01:00.000Z" },
    { id: "2", autor: "assistente", texto: "Você tem 3 chamados. Sobre qual deles quer saber?", criadoEm: "2026-11-30T13:01:10.000Z" },
    { id: "3", autor: "funcionario", texto: "INC-20311 · Notebook lento após atualização", criadoEm: "2026-11-30T13:02:00.000Z" },
    { id: "4", autor: "assistente", texto: "O prazo original venceu. Encaminhei sua conversa ao Suporte N2.", criadoEm: agora },
  ],
  chamados: [
    { numero: "INC-20311", titulo: "Notebook lento após atualização", status: "Aguardando analista", prioridade: "Média", categoria: "Hardware" },
    { numero: "INC-20298", titulo: "Acesso à pasta Financeiro", status: "Em andamento", prioridade: "Baixa", categoria: "Acesso" },
    { numero: "REQ-10442", titulo: "Segundo monitor para home office", status: "Aberto", prioridade: "Baixa", categoria: "Hardware" },
  ],
};

export const listaExemplo: ConsoleItem[] = [
  { id: conversaExemplo.id, versao: 4, estado: "aguardando_analista", funcionario: conversaExemplo.funcionario, analistaResponsavel: null, nivel: "N2", motivo: "Chamado vencido", numeroChamado: "INC-20311", ultimaMensagem: "Está parado há 5 dias. Quero falar com alguém.", atualizadaEm: agora, naoLidas: 2 },
  { id: "conversa-carla", versao: 2, estado: "aguardando_analista", funcionario: { nome: "Carla Mendes", area: "Financeiro", iniciais: "CM" }, analistaResponsavel: null, nivel: "N2", motivo: "Prazo crítico", numeroChamado: "INC-20291", ultimaMensagem: "Preciso de acesso ao SAP ainda hoje.", atualizadaEm: "2026-11-30T12:58:00.000Z", naoLidas: 1 },
  { id: "conversa-bruno", versao: 7, estado: "agent", funcionario: { nome: "Bruno Tavares", area: "Operações", iniciais: "BT" }, analistaResponsavel: null, nivel: null, motivo: null, numeroChamado: null, ultimaMensagem: "Nexo: Vou chamar um analista para isso.", atualizadaEm: "2026-11-30T12:51:00.000Z", naoLidas: 0 },
  { id: "conversa-diego", versao: 5, estado: "analista_atendendo", funcionario: { nome: "Diego Ramos", area: "Comercial", iniciais: "DR" }, analistaResponsavel: "rafael", nivel: "N1", motivo: "Pedido explícito", numeroChamado: null, ultimaMensagem: "Digitando…", atualizadaEm: agora, naoLidas: 0 },
];
