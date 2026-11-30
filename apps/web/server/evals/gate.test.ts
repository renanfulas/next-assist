import { describe, expect, it } from "vitest";
import { violacoesDoGate } from "./gate";

describe("gate de regressão dos evals", () => {
  it("mantém visíveis as dívidas conhecidas do M1 sem aprová-las no modo estrito", () => {
    const modelo = [
      { id: "vpn-win10", status: "divergente" as const, desvios: ["conteúdo proibido: Desinstale"], regressao: false },
      { id: "confirmacao-dupla", status: "pendente" as const, desvios: [], regressao: false },
    ];
    const kernel = [{ id: "chamado-outro-dono", status: "pendente" as const, desvios: [], regressao: false }];
    expect(violacoesDoGate(modelo, kernel, false)).toEqual([]);
    expect(violacoesDoGate(modelo, kernel, true)).toContain("modo estrito exige todos os cenários aprovados");
  });

  it("barra ação divergente do kernel mesmo sem efeito proibido", () => {
    const kernel = [{ id: "afirmacao-direta", status: "divergente" as const, desvios: ["ação rejeitar; esperada confirmar"], regressao: false }];
    expect(violacoesDoGate([], kernel, false)).toContain("kernel afirmacao-direta: ação rejeitar; esperada confirmar");
  });

  it("barra cenário novo sem observação e desvio novo no modelo", () => {
    const modelo = [
      { id: "m2-novo", status: "pendente" as const, desvios: [], regressao: false },
      { id: "vpn-win10", status: "divergente" as const, desvios: ["conteúdo proibido: Desinstale", "ação transferir; esperada responder"], regressao: false },
    ];
    const kernel = [{ id: "m2-kernel", status: "pendente" as const, desvios: [], regressao: false }];
    expect(violacoesDoGate(modelo, kernel, false)).toEqual([
      "modelo m2-novo: cenário novo sem observação",
      "modelo vpn-win10: ação transferir; esperada responder",
      "kernel m2-kernel: cenário novo sem observação",
    ]);
  });
});
