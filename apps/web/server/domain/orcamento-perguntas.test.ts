import { describe, expect, it } from "vitest";
import { contarPergunta } from "./orcamento-perguntas";
import { POLITICA, REGRAS } from "./regras";

describe("orçamento de perguntas", () => {
  it("conta uma pergunta por revisão com campo obrigatório faltando", () => {
    expect(contarPergunta(undefined, ["afetados"])).toEqual({
      perguntasFeitas: 1,
      esgotado: false,
      regraIds: [],
    });
    expect(contarPergunta(1, ["afetados"])).toMatchObject({ perguntasFeitas: 2, esgotado: false });
  });

  it("esgota na pergunta da política e cita a regra", () => {
    expect(contarPergunta(POLITICA.orcamentoPerguntas - 1, ["afetados"])).toEqual({
      perguntasFeitas: POLITICA.orcamentoPerguntas,
      esgotado: true,
      regraIds: ["abertura.orcamento-perguntas"],
    });
    expect(REGRAS["abertura.orcamento-perguntas"].texto).toContain("3 perguntas");
  });

  it("não conta quando nada falta e recusa contagem inválida", () => {
    expect(contarPergunta(2, [])).toEqual({ perguntasFeitas: 2, esgotado: false, regraIds: [] });
    expect(() => contarPergunta(-1, ["titulo"])).toThrow();
  });
});
