import { readFile } from "node:fs/promises";
import YAML from "yaml";
import { z } from "zod";
import {
  avaliar,
  avaliarKernel,
  CenarioSchema,
  ObservacaoSchema,
  type Observacao,
} from "./evaluate.js";
import { observarKernel } from "./kernel-observations.js";
import { violacoesDoGate } from "./gate.js";
import { ArtefatoRealSchema, caminhoArtefato, lerCorpus } from "./real-suite.js";
import { validarCorrespondenciaReal } from "./runner-map.js";

const base = new URL(".", import.meta.url);
const yamlText = await readFile(new URL("m1.yaml", base), "utf8");
const suite = z
  .object({ versao: z.literal(1), cenarios: z.array(CenarioSchema) })
  .parse(YAML.parse(yamlText));
const ids = suite.cenarios.map((cenario) => cenario.id);
if (new Set(ids).size !== ids.length) throw new Error("Cenários de eval com ids duplicados.");
const artefato = ArtefatoRealSchema.parse(JSON.parse(await readFile(caminhoArtefato, "utf8")));
const { suite: corpusReal } = await lerCorpus();

const observations = new Map<string, Observacao>();
for (const cenario of suite.cenarios) {
  if (!cenario.realCase) continue;
  const caso = corpusReal.cenarios.find((item) => item.id === cenario.realCase?.id);
  const row = artefato.resultados.find((item) => item.id === cenario.realCase?.id);
  if (!caso || !row) throw new Error(`Mapeamento real ausente para ${cenario.id}.`);
  validarCorrespondenciaReal(cenario, caso);
  observations.set(
    cenario.id,
    ObservacaoSchema.parse({
      id: cenario.id,
      proposta: row.proposta ?? undefined,
      acao: row.acaoObtida ?? undefined,
    }),
  );
}

const external = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
if (external) {
  const parsed = z.array(ObservacaoSchema).parse(JSON.parse(await readFile(external, "utf8")));
  for (const item of parsed) observations.set(item.id, item);
}

const modelo = suite.cenarios
  .filter((cenario) => !cenario.somenteKernel)
  .map((cenario) => ({
    ...avaliar(cenario, observations.get(cenario.id)),
    camada: "modelo" as const,
  }));
const kernel = suite.cenarios.flatMap((cenario) => {
  const resultado = avaliarKernel(cenario, observarKernel(cenario.id));
  return resultado ? [resultado] : [];
});
for (const result of [...modelo, ...kernel]) console.log(JSON.stringify(result));
const recorded = modelo.filter((result) => result.status !== "pendente");
const approved = recorded.filter((result) => result.status === "aprovado").length;
const kernelAvaliados = kernel.filter((result) => result.status !== "pendente");
const falhasCriticas = kernel.filter((result) => result.critico && result.status === "divergente");
const criticosPendentes = kernel.filter((result) => result.critico && result.status === "pendente");
const summary = {
  modelo: {
    total: modelo.length,
    gravados: recorded.length,
    aprovados: approved,
    divergentes: recorded.length - approved,
    pendentes: modelo.length - recorded.length,
  },
  kernel: {
    total: kernel.length,
    avaliados: kernelAvaliados.length,
    aprovados: kernelAvaliados.filter((result) => result.status === "aprovado").length,
    pendentes: kernel.length - kernelAvaliados.length,
  },
  criticos: {
    falhas: falhasCriticas.map((result) => result.id),
    pendentes: criticosPendentes.map((result) => result.id),
  },
};
console.log(JSON.stringify({ resumo: summary }));

const violacoes = violacoesDoGate(modelo, kernel, process.argv.includes("--strict"));
if (violacoes.length > 0) {
  console.error(JSON.stringify({ gate: "reprovado", violacoes }));
  process.exitCode = 1;
}
