import { RegistroDeDecisaoSchema } from "@nexo/shared";
import { expect, it } from "vitest";
import { projetarRegistroParaInterface } from "./projecao-registro";

const registro = RegistroDeDecisaoSchema.parse({
  turnoId: "turno-1",
  versaoContrato: "1",
  versaoRegras: "v1",
  versaoPrompt: "v1",
  modelo: "modelo-teste",
  estadoAnterior: {
    conversaId: "conversa-1",
    versao: 0,
    estado: "agent",
    funcionarioId: "funcionario-1",
    analistaResponsavel: null,
    rascunho: null,
  },
  entradaEfetiva: {
    tipo: "mensagem",
    conversaId: "conversa-1",
    clienteId: "123e4567-e89b-42d3-a456-426614174001",
    texto: "Preciso de ajuda",
  },
  agora: "2026-12-01T12:00:00.000Z",
  calendario: { fuso: "America/Sao_Paulo", feriados: [] },
  contextoUsado: {
    propostaObservada: {
      acao: "responder",
      conteudoSugerido: "Texto interno que não deve chegar à interface",
      entendeu: { intencao: "Ajuda", resumo: "Pedido de ajuda", dados: [], incertos: [] },
    },
  },
  desfecho: "decidido",
  entendeu: { intencao: "Ajuda", resumo: "Pedido de ajuda", dados: [], incertos: [] },
  consultou: [],
  descartes: [],
  decidiu: { acao: "responder", regras: [] },
  correcoes: [],
  seguranca: null,
  contrafactuais: [],
  custo: { tokensEntrada: 0, tokensSaida: 0, cacheados: 0, usd: null },
  latencia: {},
  origem: {},
  operacoes: [],
  recibos: [],
});

it("omite texto livre do modelo da cópia para a interface sem alterar outros dados", () => {
  const exibido = projetarRegistroParaInterface(registro);
  const propostaOriginal = registro.contextoUsado.propostaObservada as Record<string, unknown>;
  const propostaExibida = exibido.contextoUsado.propostaObservada as Record<string, unknown>;

  expect(propostaOriginal.conteudoSugerido).toBe("Texto interno que não deve chegar à interface");
  expect(propostaExibida).not.toHaveProperty("conteudoSugerido");
  expect(propostaExibida.acao).toBe("responder");
  expect(exibido.turnoId).toBe(registro.turnoId);
});
