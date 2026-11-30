import { describe, expect, it } from "vitest";
import { detectarPedidoHumano } from "./pedido-humano";
import { descreverRegra } from "./regras";

describe("pedido explícito de analista", () => {
  it.each([
    "Quero falar com um analista.",
    "Gostaria de conversar com uma pessoa do suporte.",
    "Quero falar com alguém.",
    "Falar com analista, por favor.",
    "Me transfira para um atendente, por favor.",
    "Por favor, pode me encaminhar para suporte humano?",
    "Não quero abrir chamado; prefiro falar com um analista.",
  ])("reconhece solicitação direta: %s", (texto) => {
    expect(detectarPedidoHumano(texto)).toEqual({
      pedidoExplicito: true,
      regraId: "transferencia.pedido-explicito",
    });
    expect(descreverRegra("transferencia.pedido-explicito").texto).toContain("diretamente");
  });

  it.each([
    "Minha VPN dá erro 809 no Windows 11. Só eu estou afetado e não consigo trabalhar. Por favor abra um incidente.",
    "Não quero falar com um analista. Pode abrir um chamado?",
    "Não me transfira para um atendente.",
    "A tela mostrou “Quero falar com um analista”, mas eu só quero abrir o incidente.",
    "O analista escreveu 'me transfira para suporte'. Não estou pedindo isso.",
    "> Quero falar com um analista\nO texto acima é uma citação; quero saber o prazo.",
  ])("não infere transferência: %s", (texto) => {
    expect(detectarPedidoHumano(texto)).toEqual({ pedidoExplicito: false });
  });
});
