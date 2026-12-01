import { readFile } from "node:fs/promises";
import {
  ArtefatoRealSchema,
  caminhoArtefato,
  conferirAtualidade,
  identidadePrompt,
  lerCorpus,
  novasDivergencias,
} from "./real-suite.js";

const { suite, sha256 } = await lerCorpus();
const artefato = ArtefatoRealSchema.parse(JSON.parse(await readFile(caminhoArtefato, "utf8")));
const problemas = [
  ...conferirAtualidade(artefato, identidadePrompt(), sha256, suite.cenarios),
  ...novasDivergencias(artefato),
];
if (problemas.length > 0) {
  console.error(`A avaliação real do prompt precisa ser refeita: ${problemas.join(", ")}.`);
  process.exitCode = 1;
} else {
  console.log(
    `Avaliação real atual: ${artefato.prompt.versao}, ${artefato.prompt.modelo}, ${artefato.resultados.length} casos.`,
  );
}
