import { describe, expect, it } from "vitest";
import { detectarPedidoAtualizacao } from "./pedido-atualizacao";
import { descreverRegra } from "./regras";

describe("pedido explícito de complemento ou reabertura", () => {
  it.each([
    ["Quero complementar o chamado do SAP com o novo erro.", "complementar"],
    ["Pode atualizar o ticket com a mensagem que apareceu?", "complementar"],
    ["Por favor, inclua esta informação no INC-20150.", "complementar"],
    ["Quero reabrir o chamado do SAP; o problema voltou.", "reabrir"],
    ["Pode reabrir? O acesso voltou a falhar.", "reabrir"],
  ] as const)("reconhece pedido de %s apenas como início de rascunho", (texto, tipo) => {
    expect(detectarPedidoAtualizacao(texto)).toEqual({
      pedidoExplicito: true,
      tipo,
      regraId: "atualizacao.pedido-explicito",
    });
    expect(descreverRegra("atualizacao.pedido-explicito").texto).toContain(
      "confirmação da revisão exibida",
    );
  });

  it.each([
    "O problema do SAP voltou quatro dias depois.",
    "Não quero reabrir o chamado.",
    "Não pode atualizar o ticket ainda.",
    "A analista escreveu ‘quero reabrir o chamado’, mas só estou consultando.",
    "> Pode atualizar o chamado?\nA frase acima é um exemplo.",
    "Quero atualizar o software do notebook.",
    "Quando reabrir um chamado, preciso explicar tudo de novo?",
  ])("não trata relato, citação ou negação como pedido: %s", (texto) => {
    expect(detectarPedidoAtualizacao(texto)).toEqual({ pedidoExplicito: false });
  });
});
