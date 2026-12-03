import { describe, expect, it } from "vitest";
import {
  CamposEditaveisRascunhoSchema,
  ComandoConsoleSchema,
  CriarChamadoRequestSchema,
  EntradaSchema,
  LIMITES,
  PropostaSchema,
} from "../src/index.js";

const mensagem = (texto: string) => ({
  tipo: "mensagem",
  conversaId: "c-1",
  clienteId: "d9428888-122b-4a37-bc26-cac52acbf220",
  texto,
});

describe("limites de entrada", () => {
  it("aceita a mensagem no limite e recusa a que passa dele", () => {
    expect(EntradaSchema.safeParse(mensagem("a".repeat(LIMITES.mensagem))).success).toBe(true);
    expect(EntradaSchema.safeParse(mensagem("a".repeat(LIMITES.mensagem + 1))).success).toBe(false);
  });

  it("recusa texto que o Postgres não grava: NUL e emoji partido", () => {
    expect(EntradaSchema.safeParse(mensagem("oi\u0000")).success).toBe(false);
    expect(EntradaSchema.safeParse(mensagem("oi \uD83D")).success).toBe(false);
    expect(EntradaSchema.safeParse(mensagem("oi \uDE00")).success).toBe(false);
    expect(EntradaSchema.safeParse(mensagem("oi 😀")).success).toBe(true);
  });

  it("recusa título editado vazio, só com espaços ou acima do limite", () => {
    expect(CamposEditaveisRascunhoSchema.safeParse({ titulo: "   " }).success).toBe(false);
    expect(
      CamposEditaveisRascunhoSchema.safeParse({ titulo: "a".repeat(LIMITES.titulo + 1) }).success,
    ).toBe(false);
    expect(
      CamposEditaveisRascunhoSchema.safeParse({ descricao: "a".repeat(LIMITES.descricao) }).success,
    ).toBe(true);
  });

  it("o serviço de chamados recusa descrição acima do limite", () => {
    const chamado = {
      tipo: "INC",
      donoId: "u-1",
      titulo: "VPN",
      categoria: "Rede e VPN",
      prioridade: "alta",
      afetados: "pessoa",
    };
    expect(CriarChamadoRequestSchema.safeParse({ ...chamado, descricao: "erro" }).success).toBe(
      true,
    );
    expect(
      CriarChamadoRequestSchema.safeParse({
        ...chamado,
        descricao: "a".repeat(LIMITES.descricao + 1),
      }).success,
    ).toBe(false);
  });

  it("limita nota e mensagem do analista", () => {
    const base = { versaoEsperada: 1 };
    expect(
      ComandoConsoleSchema.safeParse({
        ...base,
        tipo: "devolver",
        nota: "a".repeat(LIMITES.nota + 1),
      }).success,
    ).toBe(false);
    expect(
      ComandoConsoleSchema.safeParse({
        ...base,
        tipo: "mensagem_analista",
        texto: "a".repeat(LIMITES.mensagem + 1),
      }).success,
    ).toBe(false);
  });
});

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
