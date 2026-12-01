import { describe, expect, it } from "vitest";
import { ComandoConsoleSchema, EntradaSchema, PropostaSchema } from "../src/index.js";

describe("contratos compartilhados", () => {
  it("aceita apenas uma confirmação vinculada a uma revisão", () => {
    expect(
      EntradaSchema.safeParse({
        tipo: "confirmar_rascunho",
        conversaId: "c-1",
        clienteId: "d9428888-122b-4a37-bc26-cac52acbf220",
        rascunhoId: "r-1",
        revisao: 1,
      }).success,
    ).toBe(true);
  });

  it("aceita evidência com mensagem e autoria identificadas", () => {
    expect(
      PropostaSchema.safeParse({
        entendeu: {
          intencao: "abrir chamado",
          resumo: "VPN indisponível",
          dados: [
            {
              campo: "sintoma",
              valor: "VPN indisponível",
              evidencia: { mensagemId: "m-1", autor: "funcionario", trecho: "VPN parou" },
            },
          ],
          incertos: [],
        },
        descartes: [],
        sinais: { confianca: 0.8, motivo: "relato explícito" },
        acao: "propor_rascunho",
      }).success,
    ).toBe(true);
  });

  it("exige a versão observada pelo analista", () => {
    expect(ComandoConsoleSchema.safeParse({ tipo: "assumir", versaoEsperada: 3 }).success).toBe(
      true,
    );
    expect(ComandoConsoleSchema.safeParse({ tipo: "assumir" }).success).toBe(false);
  });
});
