import { expect, it } from "vitest";
import { extrairCompromisso } from "./contexto-compromisso";

const agora = new Date("2026-11-30T13:00:00.000Z");

it("extrai compromisso explícito de hoje e amanhã no fuso do atendimento", () => {
  expect(extrairCompromisso("Tenho reunião hoje às 15h.", agora)?.toISOString()).toBe(
    "2026-11-30T18:00:00.000Z",
  );
  expect(extrairCompromisso("Preciso acessar amanhã às 09:30.", agora)?.toISOString()).toBe(
    "2026-12-01T12:30:00.000Z",
  );
});

it("não inventa data quando falta horário ou ele é inválido", () => {
  expect(extrairCompromisso("Meu compromisso é urgente.", agora)).toBeNull();
  expect(extrairCompromisso("Tenho reunião hoje às 25h.", agora)).toBeNull();
  expect(extrairCompromisso("O prazo do chamado é amanhã às 15h.", agora)).toBeNull();
});
