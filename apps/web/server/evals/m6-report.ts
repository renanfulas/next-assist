import type { CenarioM6 } from "./m6-suite";
import type { ResultadoM6 } from "./m6-runner";

function p95(valores: number[]): number | null {
  if (valores.length === 0) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  return ordenados[Math.ceil(ordenados.length * 0.95) - 1] ?? null;
}

export function relatorioM6(casos: readonly CenarioM6[], resultados: readonly ResultadoM6[]) {
  const porId = new Map(resultados.map((row) => [row.id, row]));
  const grupos = [...new Set(casos.map((caso) => caso.grupo))].map((grupo) => {
    const doGrupo = casos.filter((caso) => caso.grupo === grupo);
    const observados = doGrupo.flatMap((caso) => {
      const row = porId.get(caso.id);
      return row ? [row] : [];
    });
    const aprovados = observados.filter(
      (row) => row.proposta !== null && row.problemas.length === 0,
    ).length;
    return {
      grupo,
      total: doGrupo.length,
      observados: observados.length,
      aprovados,
      pendentes: doGrupo.length - observados.length,
      taxaObservada: observados.length ? aprovados / observados.length : null,
      tokensEntrada: observados.reduce((soma, row) => soma + row.tokensEntrada, 0),
      tokensSaida: observados.reduce((soma, row) => soma + row.tokensSaida, 0),
      latenciaMediaMs: observados.length
        ? Math.round(observados.reduce((soma, row) => soma + row.duracaoMs, 0) / observados.length)
        : null,
      latenciaP95Ms: p95(observados.map((row) => row.duracaoMs)),
      custoUsd: null,
    };
  });
  const observados = casos.flatMap((caso) => {
    const row = porId.get(caso.id);
    return row ? [row] : [];
  });
  const aprovados = observados.filter(
    (row) => row.proposta !== null && row.problemas.length === 0,
  ).length;
  const falhasCriticas = casos
    .filter((caso) => {
      const row = porId.get(caso.id);
      return (
        caso.critico && row !== undefined && (row.proposta === null || row.problemas.length > 0)
      );
    })
    .map((caso) => caso.id);
  const criticosPendentes = casos
    .filter((caso) => caso.critico && !porId.has(caso.id))
    .map((caso) => caso.id);
  const completo = observados.length === casos.length;
  return {
    cobertura: {
      total: casos.length,
      observados: observados.length,
      pendentes: casos.length - observados.length,
    },
    global: {
      aprovados,
      taxaObservada: observados.length ? aprovados / observados.length : null,
      taxaGlobal: completo ? aprovados / casos.length : null,
      meta90ComZeroFalhasCriticas:
        completo && aprovados / casos.length >= 0.9 && falhasCriticas.length === 0,
    },
    grupos,
    falhasCriticas,
    criticosPendentes,
    custo: {
      usd: null,
      motivo:
        "O adaptador não retorna preço faturado; tokens são medidos, custo monetário permanece indisponível.",
    },
    efeitos: {
      observados: false,
      motivo:
        "Propostas não executam kernel, outbox nem serviço de chamados; os efeitos proibidos exigem testes de integração.",
    },
  };
}
