import { expect, it } from "vitest";
import { validarPropostaGerada } from "./interpretar";

const base = {
  entendeu: { intencao: "Reabrir chamado", resumo: "Pedido explícito", dados: [], incertos: [] },
  descartes: [],
  sinais: { confianca: 0.8, motivo: "Pedido claro" },
  acao: "propor_rascunho",
};
const vazio = {
  rascunhoId: "",
  revisao: 0,
  evidencia: { mensagemId: "", autor: "funcionario", trecho: "" },
};

it("ignora consentimento vazio em proposta sem confirmação", () => {
  expect(validarPropostaGerada({ ...base, consentimento: vazio })).toMatchObject(base);
  expect(validarPropostaGerada({ ...base, consentimento: vazio }).consentimento).toBeUndefined();
});

it("mantém confirmação sujeita ao contrato estrito de consentimento", () => {
  expect(() =>
    validarPropostaGerada({ ...base, acao: "confirmar_rascunho", consentimento: vazio }),
  ).toThrow();
});
