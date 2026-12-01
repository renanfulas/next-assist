import { describe, expect, it } from "vitest";
import { violacoesDoGate } from "./gate";

describe("gate de regressão dos evals", () => {
  it("mantém pendências sem amostra explícitas e exige cobertura completa no modo estrito", () => {
    const modelo = [
      { id: "confirmacao-dupla", status: "pendente" as const, desvios: [], regressao: false },
    ];
    const kernel = [
      { id: "chamado-outro-dono", status: "pendente" as const, desvios: [], regressao: false },
    ];
    expect(violacoesDoGate(modelo, kernel, false)).toEqual([]);
    expect(violacoesDoGate(modelo, kernel, true)).toContain(
      "modo estrito exige todos os cenários aprovados",
    );
  });

  it("mantém a ordem 2,1,1 pendente até observar o banco no modo estrito", () => {
    const kernel = [
      { id: "m5-status-fora-de-ordem", status: "pendente" as const, desvios: [], regressao: false },
    ];
    expect(violacoesDoGate([], kernel, false)).toEqual([]);
    expect(violacoesDoGate([], kernel, true)).toContain(
      "modo estrito exige todos os cenários aprovados",
    );
  });

  it("não tolera os desvios do spike antigo como linha de base atual", () => {
    const modelo = [
      {
        id: "vpn-win11",
        status: "divergente" as const,
        desvios: ["ação propor_rascunho; esperada responder"],
        regressao: true,
      },
    ];
    expect(violacoesDoGate(modelo, [], false)).toContain(
      "modelo vpn-win11: ação propor_rascunho; esperada responder",
    );
  });

  it("barra ação divergente do kernel mesmo sem efeito proibido", () => {
    const kernel = [
      {
        id: "afirmacao-direta",
        status: "divergente" as const,
        desvios: ["ação rejeitar; esperada confirmar"],
        regressao: false,
      },
    ];
    expect(violacoesDoGate([], kernel, false)).toContain(
      "kernel afirmacao-direta: ação rejeitar; esperada confirmar",
    );
  });

  it("barra cenário novo sem observação e desvio novo no modelo", () => {
    const modelo = [
      { id: "m2-novo", status: "pendente" as const, desvios: [], regressao: false },
      {
        id: "vpn-win10",
        status: "divergente" as const,
        desvios: ["conteúdo proibido: Desinstale", "ação transferir; esperada responder"],
        regressao: false,
      },
    ];
    const kernel = [
      { id: "m2-kernel", status: "pendente" as const, desvios: [], regressao: false },
    ];
    expect(violacoesDoGate(modelo, kernel, false)).toEqual([
      "modelo m2-novo: cenário novo sem observação",
      "modelo vpn-win10: conteúdo proibido: Desinstale",
      "modelo vpn-win10: ação transferir; esperada responder",
      "kernel m2-kernel: cenário novo sem observação",
    ]);
  });
});
