import { describe, expect, it } from "vitest";
import { triarConsentimentoPorTexto } from "./consentimento";

describe("triagem do consentimento por texto", () => {
  it("deixa passar autorizações diretas em várias formas", () => {
    for (const texto of [
      "Pode criar.",
      "Sim, pode.",
      "Manda ver.",
      "Confirmo a abertura",
      "Pode criar o chamado agora.",
      "Ok, pode seguir",
      "Fechado, pode abrir",
      "Pode sim!",
    ]) {
      expect(triarConsentimentoPorTexto(texto), texto).toMatchObject({ bloqueado: false });
    }
  });

  it("barra negação, adiamento, condição, edição, pergunta e citação", () => {
    for (const texto of [
      "Não pode criar ainda.",
      "Nao, espera.",
      "Pode criar depois",
      "Pode criar se o gestor aprovar",
      "Pode criar, mas troca o título",
      "Pode criar?",
      'O analista disse "pode criar"',
      "O analista disse pode criar, mas eu não autorizei.",
      "Segundo a Ana, pode criar",
    ]) {
      expect(triarConsentimentoPorTexto(texto), texto).toMatchObject({ bloqueado: true });
    }
  });

  it("barra mensagem longa e cita a regra", () => {
    const longa =
      "Pode criar sim porque a VPN parou de novo hoje cedo e preciso dela para a reunião";
    expect(triarConsentimentoPorTexto(longa)).toMatchObject({
      bloqueado: true,
      regraIds: ["consentimento.texto"],
    });
  });
});
