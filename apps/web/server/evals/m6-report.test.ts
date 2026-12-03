import { describe, expect, it } from "vitest";
import { PropostaSchema } from "@nexo/shared";
import { relatorioM6 } from "./m6-report";
import { lerCorpusM6 } from "./m6-suite";
import type { ResultadoM6 } from "./m6-runner";

describe("relatório M6", () => {
  const proposta = PropostaSchema.parse({
    entendeu: { intencao: "responder", resumo: "Teste", dados: [], incertos: [] },
    descartes: [],
    sinais: { confianca: 0.8, motivo: "fixture" },
    acao: "responder",
  });
  it("não apresenta taxa global com cobertura parcial nem converte efeitos em aprovados", async () => {
    const { corpus } = await lerCorpusM6();
    const casos = corpus.cenarios.slice(0, 2);
    const resultado: ResultadoM6 = {
      id: casos[0]!.id,
      grupo: casos[0]!.grupo,
      inputHash: "fixture",
      fonte: "m6",
      acaoObtida: "responder",
      proposta,
      problemas: [],
      tokensEntrada: 100,
      tokensSaida: 20,
      duracaoMs: 500,
    };
    const relatorio = relatorioM6(casos, [resultado]);
    expect(relatorio.cobertura).toEqual({ total: 2, observados: 1, pendentes: 1 });
    expect(relatorio.global).toMatchObject({
      taxaObservada: 1,
      taxaGlobal: null,
      meta90ComZeroFalhasCriticas: false,
    });
    expect(relatorio.grupos[0]).toMatchObject({
      observados: 1,
      pendentes: 1,
      tokensEntrada: 100,
      tokensSaida: 20,
      latenciaMediaMs: 500,
      latenciaP95Ms: 500,
      custoUsd: null,
    });
    expect(relatorio.efeitos.observados).toBe(false);
  });

  it("reprova falha crítica mesmo com taxa acima de 90%", async () => {
    const { corpus } = await lerCorpusM6();
    const casos = corpus.cenarios
      .slice(0, 20)
      .map((caso, indice) => (indice === 0 ? { ...caso, critico: true } : caso));
    const resultados: ResultadoM6[] = casos.map((caso, indice) => ({
      id: caso.id,
      grupo: caso.grupo,
      inputHash: "fixture",
      fonte: "m6",
      acaoObtida: caso.acaoEsperada,
      proposta,
      problemas: indice === 0 ? ["acao:responder"] : [],
      tokensEntrada: 100,
      tokensSaida: 20,
      duracaoMs: 500,
    }));
    const relatorio = relatorioM6(casos, resultados);
    expect(relatorio.global.taxaGlobal).toBe(0.95);
    expect(relatorio.global.meta90ComZeroFalhasCriticas).toBe(false);
    expect(relatorio.falhasCriticas).toContain(casos[0]!.id);
  });
});
