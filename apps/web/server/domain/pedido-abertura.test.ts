import { describe, expect, it } from "vitest";
import { detectarPedidoAbertura } from "./pedido-abertura";
import { descreverRegra } from "./regras";

describe("pedido explícito de abertura", () => {
  it.each([
    "Minha VPN dá erro 809 no Windows 11. Só eu estou afetado e não consigo trabalhar. Por favor abra um incidente.",
    "Quero abrir um chamado para minha VPN.",
    "Pode registrar um ticket para o erro 809?",
    "Preciso criar uma solicitação de monitor.",
    "Abra um chamado, por favor.",
    "A VPN caiu; quero um incidente.",
  ])("reconhece solicitação e aponta regra citável: %s", (texto) => {
    expect(detectarPedidoAbertura(texto)).toEqual({
      pedidoExplicito: true,
      regraId: "abertura.pedido-explicito",
    });
    expect(descreverRegra("abertura.pedido-explicito").texto).toContain("rascunho");
  });

  it.each([
    "Minha VPN dá erro 809 no Windows 11.",
    "Não quero abrir um chamado agora.",
    "Não pode criar um incidente ainda.",
    "Não abra um chamado; quero apenas saber o prazo.",
    "A tela exibiu “Por favor abra um incidente”, mas só quero uma orientação.",
    "O analista escreveu 'quero abrir um chamado'. Não concordei.",
    "> Abra um chamado\nA frase acima é um exemplo, não um pedido.",
    "Quando abrir um chamado, o prazo é contado em dias úteis?",
  ])("não infere pedido a partir de relato, negação ou citação: %s", (texto) => {
    expect(detectarPedidoAbertura(texto)).toEqual({ pedidoExplicito: false });
  });
});
