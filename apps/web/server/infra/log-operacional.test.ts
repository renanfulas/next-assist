import { afterEach, expect, it, vi } from "vitest";
import { registrarFalhaOperacional } from "./log-operacional";

afterEach(() => vi.restoreAllMocks());

it("registra IDs e tipo do erro sem vazar o texto da mensagem", () => {
  const erro = new Error("texto privado do funcionário");
  Object.assign(erro, { code: "ETIMEDOUT" });
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

  registrarFalhaOperacional(
    { etapa: "interpretacao", conversaId: "conversa-1", turnoId: "turno-1" },
    erro,
  );

  const registro = String(log.mock.calls[0]?.[0]);
  expect(registro).toContain('"conversaId":"conversa-1"');
  expect(registro).toContain('"codigo":"ETIMEDOUT"');
  expect(registro).not.toContain("texto privado do funcionário");
});
