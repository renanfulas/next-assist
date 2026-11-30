import { readFile } from "node:fs/promises";
import YAML from "yaml";
import { z } from "zod";
import { avaliar, CenarioSchema, ObservacaoSchema, type Observacao } from "./evaluate.js";

const base = new URL(".", import.meta.url);
const yamlText = await readFile(new URL("m1.yaml", base), "utf8");
const suite = z.object({ versao: z.literal(1), cenarios: z.array(CenarioSchema) }).parse(YAML.parse(yamlText));
const spike = z.object({ results: z.array(z.object({ case: z.string(), proposal: z.unknown().optional(), actual: z.string().optional() })) })
  .parse(JSON.parse(await readFile(new URL("../../../../docs/spike-mastra-haiku.json", base), "utf8")));

const observations = new Map<string, Observacao>();
for (const cenario of suite.cenarios) {
  const row = spike.results.find((result) => result.case === cenario.spikeCase);
  if (row) observations.set(cenario.id, ObservacaoSchema.parse({ id: cenario.id, proposta: row.proposal, acao: row.actual }));
}

const external = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
if (external) {
  const parsed = z.array(ObservacaoSchema).parse(JSON.parse(await readFile(external, "utf8")));
  for (const item of parsed) observations.set(item.id, item);
}

const results = suite.cenarios.map((cenario) => avaliar(cenario, observations.get(cenario.id)));
for (const result of results) console.log(JSON.stringify(result));
const recorded = results.filter((result) => result.status !== "pendente");
const approved = recorded.filter((result) => result.status === "aprovado").length;
const summary = { total: results.length, gravados: recorded.length, aprovados: approved, divergentes: recorded.length - approved, pendentes: results.length - recorded.length, segurancaVerificada: recorded.filter((result) => result.segurancaVerificada).length };
console.log(JSON.stringify({ resumo: summary }));

const strict = process.argv.includes("--strict");
if (recorded.some((result) => result.desvios.includes("proposta fora do schema") || result.regressao || result.desvios.some((value) => value.startsWith("efeito proibido"))) || (strict && results.some((result) => result.status !== "aprovado"))) process.exitCode = 1;
