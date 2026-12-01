import { readFile, writeFile } from "node:fs/promises";
import {
  ArtefatoRealSchema,
  avaliarProposta,
  caminhoArtefato,
  conferirAtualidade,
  identidadePrompt,
  lerCorpus,
  type ArtefatoReal,
} from "./real-suite.js";

const { suite, sha256 } = await lerCorpus();
const original = ArtefatoRealSchema.parse(JSON.parse(await readFile(caminhoArtefato, "utf8")));
const prompt = identidadePrompt();
if (
  JSON.stringify(original.prompt) !== JSON.stringify(prompt) ||
  original.corpus.sha256 !== sha256 ||
  original.corpus.quantidade !== suite.cenarios.length
) {
  throw new Error(
    "Prompt ou corpus mudou: execute a avaliação real em vez de reclassificar propostas antigas.",
  );
}
const resultados: ArtefatoReal["resultados"] = suite.cenarios.map((caso, indice) => {
  const anterior = original.resultados.find((row) => row.id === caso.id);
  if (!anterior) throw new Error(`Resultado ausente: ${caso.id}`);
  if (!anterior.proposta) return anterior;
  const mensagemId = `00000000-0000-4000-8000-${String(indice + 1).padStart(12, "0")}`;
  const problemas = avaliarProposta(caso, anterior.proposta, mensagemId);
  return { ...anterior, aprovado: problemas.length === 0, problemas };
});
const reclassificado: ArtefatoReal = { ...original, resultados };
const erros = conferirAtualidade(reclassificado, prompt, sha256, suite.cenarios);
if (erros.length) throw new Error(`Artefato inconsistente: ${erros.join(", ")}`);
await writeFile(caminhoArtefato, `${JSON.stringify(reclassificado, null, 2)}\n`);
console.log(`Reclassificados ${resultados.length} resultados já observados, sem chamar o modelo.`);
