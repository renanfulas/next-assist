import type { CenarioM6 } from "./m6-suite";
import type { ResultadoM6 } from "./m6-runner";

/** Gate de entrega: exige execução real atual do corpus completo e zero falha crítica. */
export function violacoesReleaseM6(
  casos: readonly CenarioM6[],
  resultados: readonly ResultadoM6[],
): string[] {
  const violacoes: string[] = [];
  const ids = new Set(casos.map((caso) => caso.id));
  if (ids.size !== casos.length) violacoes.push("corpus com ids duplicados");
  if (casos.length < 30) violacoes.push(`corpus incompleto: ${casos.length}/30`);
  const observados = new Map<string, ResultadoM6>();
  for (const row of resultados) {
    if (!ids.has(row.id)) violacoes.push(`resultado desconhecido: ${row.id}`);
    if (observados.has(row.id)) violacoes.push(`resultado duplicado: ${row.id}`);
    observados.set(row.id, row);
  }
  const aprovados = casos.filter((caso) => {
    const row = observados.get(caso.id);
    if (!row) {
      violacoes.push(`sem observação real: ${caso.id}`);
      return false;
    }
    if (row.fonte !== "m6") violacoes.push(`observação herdada, requer execução M6: ${caso.id}`);
    if (!row.proposta && row.problemas.length === 0)
      violacoes.push(`resultado inconsistente: ${caso.id}`);
    if (caso.critico && (row.problemas.length > 0 || row.proposta === null))
      violacoes.push(`falha crítica: ${caso.id}`);
    return row.fonte === "m6" && row.proposta !== null && row.problemas.length === 0;
  }).length;
  if (casos.length && aprovados / casos.length < 0.9)
    violacoes.push(`acerto global ${((100 * aprovados) / casos.length).toFixed(1)}% abaixo de 90%`);
  return violacoes;
}
