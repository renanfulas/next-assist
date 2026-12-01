import { describe, expect, it } from "vitest";
import { CenarioSchema } from "./evaluate.js";
import { CenarioRealSchema } from "./real-suite.js";
import { validarCorrespondenciaReal } from "./runner-map.js";

const cenario = CenarioSchema.parse({
  id: "vpn",
  grupo: "artigo",
  entrada: "VPN erro 809.",
  acaoEsperada: "responder",
  realCase: { id: "real-vpn", rascunho: false, sistemaEquipamento: null },
});
const real = CenarioRealSchema.parse({
  id: "real-vpn",
  grupo: "artigo",
  texto: "VPN erro 809.",
  acaoEsperada: "responder",
});

describe("mapeamento do eval gravado ao real", () => {
  it("usa uma proposta real apenas com texto e contexto equivalentes", () => {
    expect(() => validarCorrespondenciaReal(cenario, real)).not.toThrow();
    expect(() =>
      validarCorrespondenciaReal({ ...cenario, entrada: "Outro problema" }, real),
    ).toThrow("Mapeamento real inválido");
    expect(() =>
      validarCorrespondenciaReal(
        { ...cenario, realCase: { ...cenario.realCase!, rascunho: true } },
        real,
      ),
    ).toThrow("Mapeamento real inválido");
    expect(() =>
      validarCorrespondenciaReal(cenario, { ...real, sistemaEquipamento: "Windows 11" }),
    ).toThrow("Mapeamento real inválido");
  });
});
