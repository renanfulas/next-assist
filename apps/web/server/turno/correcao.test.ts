import { describe, expect, it } from "vitest";
import type { Proposta } from "@nexo/shared";
import type { Decisao } from "../kernel/decidir";
import { correcaoDaProposta } from "./correcao";

const proposta = {
  acao: "propor_rascunho",
  entendeu: { intencao: "abrir", resumo: "VPN", dados: [], incertos: [] },
  descartes: [],
  sinais: { confianca: 0.8, motivo: "direto" },
} satisfies Proposta;
const decisao = {
  acao: "rascunho",
  regras: [],
  resposta: { codigo: "rascunho_pronto" },
  operacao: null,
  estado: {
    conversaId: "c",
    versao: 0,
    estado: "agent",
    funcionarioId: "f",
    analistaResponsavel: null,
    rascunho: null,
  },
} satisfies Decisao;

describe("correção exibida ao funcionário", () => {
  it("não chama a tradução normal de ação de correção", () => {
    expect(correcaoDaProposta(proposta, decisao)).toBeNull();
  });
  it("mostra quando o kernel converte a proposta por uma guarda", () => {
    expect(
      correcaoDaProposta(
        { ...proposta, acao: "transferir" },
        { ...decisao, regras: ["abertura.pedido-explicito"] },
      ),
    ).toEqual({ proposto: "transferir", aplicado: "rascunho", regra: "abertura.pedido-explicito" });
  });
});
