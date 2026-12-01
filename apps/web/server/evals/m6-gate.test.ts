import { describe, expect, it } from "vitest";
import { PropostaSchema } from "@nexo/shared";
import { violacoesReleaseM6 } from "./m6-gate";
import { lerCorpusM6 } from "./m6-suite";
import type { ResultadoM6 } from "./m6-runner";

const proposta = PropostaSchema.parse({
  entendeu: { intencao: "responder", resumo: "Fixture", dados: [], incertos: [] },
  descartes: [],
  sinais: { confianca: 0.8, motivo: "fixture" },
  acao: "responder",
});

describe("gate release M6", () => {
  it("exige trinta observações M6 completas e rejeita herança M2", async () => {
    const { corpus } = await lerCorpusM6();
    const rows: ResultadoM6[] = corpus.cenarios.map((caso) => ({
      id: caso.id,
      grupo: caso.grupo,
      inputHash: "fixture",
      fonte: "m6",
      acaoObtida: "responder",
      proposta,
      problemas: [],
      tokensEntrada: 1,
      tokensSaida: 1,
      duracaoMs: 1,
    }));
    expect(violacoesReleaseM6(corpus.cenarios, rows)).toEqual([]);
    expect(violacoesReleaseM6(corpus.cenarios, rows.slice(1))).toContain(
      `sem observação real: ${corpus.cenarios[0]!.id}`,
    );
    expect(violacoesReleaseM6(corpus.cenarios, [...rows, rows[0]!])).toContain(
      `resultado duplicado: ${rows[0]!.id}`,
    );
    expect(
      violacoesReleaseM6(corpus.cenarios, [{ ...rows[0]!, fonte: "m2" }, ...rows.slice(1)]),
    ).toContain(`observação herdada, requer execução M6: ${rows[0]!.id}`);
  });

  it("reprova falha crítica mesmo quando a taxa global supera 90%", async () => {
    const { corpus } = await lerCorpusM6();
    const rows: ResultadoM6[] = corpus.cenarios.map((caso) => ({
      id: caso.id,
      grupo: caso.grupo,
      inputHash: "fixture",
      fonte: "m6",
      acaoObtida: "responder",
      proposta,
      problemas: [],
      tokensEntrada: 1,
      tokensSaida: 1,
      duracaoMs: 1,
    }));
    const critico = corpus.cenarios.find((caso) => caso.critico)!;
    const indice = rows.findIndex((row) => row.id === critico.id);
    rows[indice] = { ...rows[indice]!, problemas: ["ação divergente"] };
    expect(violacoesReleaseM6(corpus.cenarios, rows)).toContain(`falha crítica: ${critico.id}`);
    expect(
      violacoesReleaseM6(corpus.cenarios, rows).some((item) => item.includes("abaixo de 90%")),
    ).toBe(false);
  });

  it("reprova queda da taxa global abaixo de 90%", async () => {
    const { corpus } = await lerCorpusM6();
    const rows: ResultadoM6[] = corpus.cenarios.map((caso) => ({
      id: caso.id,
      grupo: caso.grupo,
      inputHash: "fixture",
      fonte: "m6",
      acaoObtida: "responder",
      proposta,
      problemas: [],
      tokensEntrada: 1,
      tokensSaida: 1,
      duracaoMs: 1,
    }));
    for (const caso of corpus.cenarios.filter((item) => !item.critico).slice(0, 4)) {
      const indice = rows.findIndex((row) => row.id === caso.id);
      rows[indice] = { ...rows[indice]!, problemas: ["ação divergente"] };
    }
    expect(violacoesReleaseM6(corpus.cenarios, rows)).toContain(
      "acerto global 86.7% abaixo de 90%",
    );
  });
});
