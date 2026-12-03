import { describe, expect, it } from "vitest";
import { RegistroDeDecisaoSchema, type CamposRascunho, type Chamado } from "@nexo/shared";
import { VERSAO_REGRAS } from "../domain/regras";
import { decidir } from "./decidir";
import { reproduzirDecisao } from "./replay";

const agora = "2026-11-30T13:00:00.000Z";
const estado = {
  conversaId: "c-replay",
  versao: 0,
  estado: "agent" as const,
  funcionarioId: "ana",
  analistaResponsavel: null,
  rascunho: null,
};
const entrada = {
  tipo: "mensagem" as const,
  conversaId: estado.conversaId,
  clienteId: "123e4567-e89b-42d3-a456-426614174001",
  texto: "Abra um chamado para minha VPN",
};
const proposta = {
  entendeu: { intencao: "abrir chamado", resumo: "VPN indisponível", dados: [], incertos: [] },
  descartes: [{ oQue: "Artigo Windows 10", motivo: "A máquina usa Windows 11." }],
  sinais: { confianca: 0.8, motivo: "Pedido direto" },
  acao: "responder" as const,
};
const camposPropostos: CamposRascunho = {
  tipo: "INC",
  titulo: "VPN indisponível",
  descricao: "Erro na VPN",
  categoria: "Rede e VPN",
  afetados: "pessoa",
  criadoEm: agora,
};
const operacaoId = "123e4567-e89b-42d3-a456-426614174002";
const decisao = decidir(estado, entrada, {
  donoId: "ana",
  agora: new Date(agora),
  prioridade: "alta",
  candidatos: [],
  calendario: { feriados: [] },
  operacaoId,
  proposta,
  camposPropostos,
});
const registro = RegistroDeDecisaoSchema.parse({
  turnoId: "t-replay",
  versaoContrato: "1",
  versaoRegras: VERSAO_REGRAS,
  versaoPrompt: "teste",
  modelo: "fixture",
  estadoAnterior: estado,
  entradaEfetiva: entrada,
  agora,
  calendario: { fuso: "America/Sao_Paulo", feriados: [] },
  contextoUsado: {
    chamados: [],
    propostaObservada: proposta,
    operacaoDoRascunho: null,
    kernel: {
      operacaoId,
      prioridade: "alta",
      camposPropostos,
      estadoResultante: { ...decisao.estado, versao: 1 },
    },
  },
  desfecho: "decidido",
  entendeu: proposta.entendeu,
  consultou: [],
  descartes: proposta.descartes,
  decidiu: { acao: decisao.acao, regras: decisao.regras },
  correcoes: [{ proposto: proposta.acao, aplicado: decisao.acao, regra: "kernel.guardas" }],
  seguranca: { valor: 0.8, componentes: [] },
  contrafactuais: [],
  custo: { tokensEntrada: 0, tokensSaida: 0, cacheados: 0, usd: null },
  latencia: { total: 0 },
  origem: { acao: "Regra" },
  operacoes: [],
  recibos: [],
});

describe("replay puro do Registro de Decisão", () => {
  it("reproduz o estado e a correção com relógio e contexto gravados", () => {
    expect(reproduzirDecisao(registro)).toMatchObject({
      status: "igual",
      esperado: { acao: "rascunho" },
    });
  });

  it("detecta divergência em regra ou estado adulterado", () => {
    expect(
      reproduzirDecisao({ ...registro, decidiu: { acao: "responder", regras: [] } }),
    ).toMatchObject({ status: "divergente", diferencas: ["Ação", "Regras"] });
  });

  it("declara versão ou contexto antigo indisponível", () => {
    expect(reproduzirDecisao({ ...registro, versaoRegras: "antiga" }).status).toBe("indisponivel");
    expect(reproduzirDecisao({ ...registro, contextoUsado: {} }).status).toBe("indisponivel");
  });

  it("usa os feriados registrados ao reproduzir a seleção de chamado", () => {
    const estadoConsulta = { ...estado, versao: 1 };
    const chamado: Chamado = {
      numero: "INC-20311",
      donoId: "ana",
      tipo: "INC",
      titulo: "Acesso ao sistema",
      descricao: "Acesso indisponível",
      categoria: "Acesso",
      prioridade: "alta",
      afetados: "pessoa",
      status: "aberto",
      abertoEm: "2026-11-27T18:00:00.000Z",
      atualizadoEm: "2026-11-27T18:00:00.000Z",
      resolvidoEm: null,
      prazoRespostaEm: null,
    };
    const entradaConsulta = {
      tipo: "selecionar_chamado" as const,
      conversaId: estadoConsulta.conversaId,
      clienteId: "123e4567-e89b-42d3-a456-426614174003",
      numeroChamado: chamado.numero,
    };
    const calendario = { feriados: ["2026-11-30"] };
    const resultado = decidir(estadoConsulta, entradaConsulta, {
      donoId: "ana",
      agora: new Date("2026-11-30T13:00:00.000Z"),
      prioridade: null,
      candidatos: [],
      calendario,
      operacaoId,
      chamadoSelecionado: chamado,
      consultaAtual: true,
    });
    expect(resultado.acao).toBe("responder");
    const registroConsulta = RegistroDeDecisaoSchema.parse({
      ...registro,
      estadoAnterior: estadoConsulta,
      entradaEfetiva: entradaConsulta,
      calendario: { fuso: "America/Sao_Paulo", ...calendario },
      contextoUsado: {
        ...registro.contextoUsado,
        chamados: [],
        chamadoSelecionado: chamado,
        consultaOrigem: "atual",
        propostaObservada: null,
        kernel: {
          operacaoId,
          prioridade: null,
          camposPropostos: null,
          estadoResultante: { ...resultado.estado, versao: 2 },
        },
      },
      desfecho: "decidido",
      entendeu: null,
      decidiu: { acao: resultado.acao, regras: resultado.regras },
      correcoes: [],
      seguranca: null,
      contrafactuais: [],
    });
    expect(reproduzirDecisao(registroConsulta)).toMatchObject({ status: "igual" });
  });
});
