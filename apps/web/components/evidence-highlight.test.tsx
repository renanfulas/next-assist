import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TextoComEvidencias, segmentarEvidencias } from "./evidence-highlight";

describe("evidências no texto original", () => {
  it("destaca apenas a evidência verificada e ignora intervalos sobrepostos", () => {
    expect(
      segmentarEvidencias("VPN no Windows 11 não conecta", [
        { mensagemId: "m", campo: "sistema", trecho: "Windows 11", verificada: true },
        { mensagemId: "m", campo: "sistema", trecho: "Windows", verificada: true },
        { mensagemId: "m", campo: "erro", trecho: "não conecta", verificada: false },
      ]),
    ).toEqual([
      { texto: "VPN no ", campo: null },
      { texto: "Windows 11", campo: "sistema" },
      { texto: " não conecta", campo: null },
    ]);
  });

  it("escapa conteúdo da mensagem ao renderizar", () => {
    const html = renderToStaticMarkup(
      <TextoComEvidencias
        texto={"<script>alert(1)</script> Windows 11"}
        evidencias={[{ mensagemId: "m", campo: "sistema", trecho: "Windows 11", verificada: true }]}
      />,
    );
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("<mark");
  });
});
