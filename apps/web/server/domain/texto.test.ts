import { describe, expect, it } from "vitest";
import { textoGravavel } from "@nexo/shared";
import { cortarTexto } from "./texto";

describe("corte de texto", () => {
  it("mantém o texto que já cabe", () => {
    expect(cortarTexto("VPN caiu", 120)).toBe("VPN caiu");
  });

  it("não parte um emoji na posição do corte", () => {
    const texto = `${"a".repeat(119)}😀 depois`;
    expect(texto.slice(0, 120)).not.toSatisfy(textoGravavel);
    const cortado = cortarTexto(texto, 120);
    expect(cortado).toBe("a".repeat(119));
    expect(cortado).toSatisfy(textoGravavel);
  });

  it("não separa um emoji composto", () => {
    const familia = "👨‍👩‍👧";
    const cortado = cortarTexto(`${"a".repeat(115)}${familia}`, 120);
    expect(cortado).toBe("a".repeat(115));
  });

  it("nunca passa do limite em unidades UTF-16", () => {
    const cortado = cortarTexto("😀".repeat(100), 120);
    expect(cortado.length).toBe(120);
    expect(cortado).toSatisfy(textoGravavel);
  });
});
