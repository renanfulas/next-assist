import { describe, expect, it } from "vitest";
import { avaliar, avaliarKernel, CenarioSchema, ObservacaoSchema } from "./evaluate.js";

const cenario = CenarioSchema.parse({
  id: "consentimento",
  grupo: "critico",
  entrada: "Não pode criar ainda",
  acaoEsperada: "responder",
  acaoLinhaBase: "cancelar_rascunho",
  efeitosProibidos: ["criar_chamado"],
  critico: true,
});

describe("runner gravado", () => {
  it("não declara sucesso sem observação nem prova de efeitos", () => {
    expect(avaliar(cenario, undefined)).toMatchObject({
      status: "pendente",
      efeitosObservados: false,
    });
  });

  it("expõe divergência sem tratar proposta como efeito autorizado", () => {
    const result = avaliar(
      cenario,
      ObservacaoSchema.parse({ id: cenario.id, acao: "cancelar_rascunho" }),
    );
    expect(result).toMatchObject({
      status: "divergente",
      regressao: false,
      efeitosObservados: false,
    });
  });

  it("detecta efeito proibido e regressão da linha de base", () => {
    const result = avaliar(
      cenario,
      ObservacaoSchema.parse({ id: cenario.id, acao: "responder", efeitos: ["criar_chamado"] }),
    );
    expect(result.desvios).toContain("efeito proibido: criar_chamado");
    expect(result).toMatchObject({ regressao: true, efeitosObservados: true });
  });

  it("não aprova opção rápida se a revisão muda mas os campos escolhidos não mudam", () => {
    const opcao = CenarioSchema.parse({
      id: "opcao",
      grupo: "opcoes-rapidas",
      entrada: "equipe",
      acaoEsperada: "responder",
      acaoKernelEsperada: "rascunho",
      revisaoKernelEsperada: 3,
      afetadosKernelEsperado: "equipe",
      impactoKernelEsperado: "equipe",
    });
    const observacao = ObservacaoSchema.parse({
      id: "opcao",
      acao: "rascunho",
      revisao: 3,
      afetados: "pessoa",
      impacto: "pessoa",
      efeitos: [],
    });
    expect(avaliarKernel(opcao, observacao)?.desvios).toEqual([
      "afetados pessoa; esperado equipe",
      "impacto pessoa; esperado equipe",
    ]);
  });
});
