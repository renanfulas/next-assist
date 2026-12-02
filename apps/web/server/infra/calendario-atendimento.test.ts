import { describe, expect, it } from "vitest";
import { parsearFeriadosAtendimento } from "./calendario-atendimento";

describe("feriados configurados para o atendimento", () => {
  it("aceita datas locais válidas, remove espaços e ordena a configuração", () => {
    expect(parsearFeriadosAtendimento("2026-12-25, 2026-11-30")).toEqual([
      "2026-11-30",
      "2026-12-25",
    ]);
  });

  it("usa calendário sem feriados quando a variável está vazia", () => {
    expect(parsearFeriadosAtendimento("  ")).toEqual([]);
    expect(parsearFeriadosAtendimento(undefined)).toEqual([]);
  });

  it("rejeita data impossível e feriado duplicado", () => {
    expect(() => parsearFeriadosAtendimento("2026-02-30")).toThrow(
      "FERIADOS_ATENDIMENTO deve conter datas válidas",
    );
    expect(() => parsearFeriadosAtendimento("2026-12-25,2026-12-25")).toThrow(
      "FERIADOS_ATENDIMENTO deve conter datas válidas",
    );
  });
});
