import { readFile, rename, writeFile } from "node:fs/promises";
import { PropostaSchema } from "@nexo/shared";
import { z } from "zod";
import { interpretar } from "../agent/interpretar";
import {
  ArtefatoRealSchema,
  caminhoArtefato,
  conferirAtualidade,
  identidadePrompt,
  lerCorpus,
} from "./real-suite";
import {
  avaliarM6,
  caminhoArtefatoM6,
  fixtureM6,
  GrupoM6Schema,
  lerCorpusM6,
  type CenarioM6,
} from "./m6-suite";
import { relatorioM6 } from "./m6-report";
import { violacoesReleaseM6 } from "./m6-gate";

const ResultadoM6Schema = z.object({
  id: z.string(),
  grupo: GrupoM6Schema,
  inputHash: z.string(),
  fonte: z.enum(["m2", "m6"]),
  acaoObtida: PropostaSchema.shape.acao.nullable(),
  proposta: PropostaSchema.nullable(),
  problemas: z.array(z.string()),
  tokensEntrada: z.number().int().nonnegative(),
  tokensSaida: z.number().int().nonnegative(),
  duracaoMs: z.number().int().nonnegative(),
});
export type ResultadoM6 = z.infer<typeof ResultadoM6Schema>;
const ArtefatoM6Schema = z.object({
  versao: z.literal(1),
  avaliadoEm: z.string().datetime(),
  prompt: z.object({
    versao: z.string(),
    sha256: z.string(),
    modelo: z.string(),
    maxOutputTokens: z.number().int().positive(),
    contextoVersao: z.string(),
    contextoSha256: z.string(),
  }),
  corpusSha256: z.string(),
  resultados: z.array(ResultadoM6Schema),
});
type ArtefatoM6 = z.infer<typeof ArtefatoM6Schema>;

async function lerM6(sha: string, substituirDesatualizado: boolean): Promise<ArtefatoM6 | null> {
  let bruto: string;
  try {
    bruto = await readFile(caminhoArtefatoM6, "utf8");
  } catch (erro: unknown) {
    if (erro instanceof Error && "code" in erro && erro.code === "ENOENT") return null;
    throw erro;
  }
  const artefato = ArtefatoM6Schema.parse(JSON.parse(bruto));
  if (
    artefato.corpusSha256 !== sha ||
    JSON.stringify(artefato.prompt) !== JSON.stringify(identidadePrompt())
  ) {
    if (substituirDesatualizado) return null;
    throw new Error("Artefato M6 desatualizado: corpus, prompt ou modelo mudou.");
  }
  return artefato;
}

async function gravadosM2(casos: readonly CenarioM6[]): Promise<ResultadoM6[]> {
  const { suite, sha256 } = await lerCorpus();
  const antigo = ArtefatoRealSchema.parse(JSON.parse(await readFile(caminhoArtefato, "utf8")));
  const problemas = conferirAtualidade(antigo, identidadePrompt(), sha256, suite.cenarios);
  if (problemas.length) return [];
  return casos.flatMap((caso, indice) => {
    const base = suite.cenarios.find((item) => item.id === caso.id);
    const row = antigo.resultados.find((item) => item.id === caso.id);
    if (
      !base ||
      !row ||
      !row.proposta ||
      base.texto !== caso.texto ||
      (base.rascunho ?? false) !== caso.rascunho ||
      (base.sistemaEquipamento ?? null) !== caso.sistemaEquipamento ||
      caso.chamados.length ||
      caso.artigoInjetado
    )
      return [];
    // Os dez casos M2 ocupam o mesmo índice no início do corpus M6; assim a
    // evidência gravada mantém o mesmo mensagemId da chamada original.
    const indiceAntigo = suite.cenarios.findIndex((item) => item.id === caso.id);
    if (indiceAntigo !== indice) return [];
    const fixture = fixtureM6(caso, indice);
    return [
      {
        id: caso.id,
        grupo: caso.grupo,
        inputHash: fixture.hash,
        fonte: "m2" as const,
        acaoObtida: row.proposta.acao,
        proposta: row.proposta,
        problemas: avaliarM6(caso, row.proposta, fixture.entrada.clienteId),
        tokensEntrada: row.tokensEntrada,
        tokensSaida: row.tokensSaida,
        duracaoMs: row.duracaoMs,
      },
    ];
  });
}

async function salvarM6(artefato: ArtefatoM6): Promise<void> {
  const temporario = new URL("m6-real.json.tmp", import.meta.url);
  await writeFile(temporario, `${JSON.stringify(artefato, null, 2)}\n`);
  await rename(temporario, caminhoArtefatoM6);
}

async function main() {
  const modo = process.argv.find((arg) => arg.startsWith("--mode="))?.split("=")[1] ?? "gravado";
  if (modo !== "gravado" && modo !== "real") throw new Error("Use --mode=gravado ou --mode=real.");
  const grupoTexto = process.argv.find((arg) => arg.startsWith("--group="))?.split("=")[1];
  const grupo = grupoTexto ? GrupoM6Schema.parse(grupoTexto) : null;
  const casoId = process.argv.find((arg) => arg.startsWith("--id="))?.slice("--id=".length) ?? null;
  const { corpus, sha256 } = await lerCorpusM6();
  const casos = corpus.cenarios.filter(
    (caso) => (!grupo || caso.grupo === grupo) && (!casoId || caso.id === casoId),
  );
  if (casos.length === 0)
    throw new Error(
      `Nenhum cenário M6 corresponde aos filtros: ${grupo ?? "todos"}, ${casoId ?? "todos"}.`,
    );
  let artefato = await lerM6(sha256, modo === "real");
  const m2 = await gravadosM2(corpus.cenarios);
  const resultados = new Map<string, ResultadoM6>(m2.map((row) => [row.id, row]));
  if (
    artefato &&
    new Set(artefato.resultados.map((row) => row.id)).size !== artefato.resultados.length
  )
    throw new Error("Artefato M6 com resultados duplicados.");
  for (const row of artefato?.resultados ?? []) {
    const indice = corpus.cenarios.findIndex((caso) => caso.id === row.id);
    const caso = corpus.cenarios[indice];
    if (
      !caso ||
      row.fonte !== "m6" ||
      row.inputHash !== fixtureM6(caso, indice).hash ||
      row.grupo !== caso.grupo ||
      row.acaoObtida !== (row.proposta?.acao ?? null) ||
      (!row.proposta && row.problemas.length === 0) ||
      (row.proposta &&
        JSON.stringify(row.problemas) !==
          JSON.stringify(avaliarM6(caso, row.proposta, fixtureM6(caso, indice).entrada.clienteId)))
    )
      throw new Error(`Resultado M6 incompatível: ${row.id}`);
    resultados.set(row.id, row);
  }
  if (modo === "real") {
    if (!process.env.ANTHROPIC_API_KEY)
      throw new Error("ANTHROPIC_API_KEY ausente no ambiente para modo real.");
    for (const caso of casos) {
      const indice = corpus.cenarios.findIndex((item) => item.id === caso.id);
      const fixture = fixtureM6(caso, indice);
      let row: ResultadoM6;
      const inicio = performance.now();
      try {
        const resposta = await interpretar(
          fixture.entrada,
          fixture.estado,
          fixture.artigos,
          fixture.chamados,
          fixture.equipamentos,
        );
        row = {
          id: caso.id,
          grupo: caso.grupo,
          inputHash: fixture.hash,
          fonte: "m6",
          acaoObtida: resposta.proposta.acao,
          proposta: resposta.proposta,
          problemas: avaliarM6(caso, resposta.proposta, fixture.entrada.clienteId),
          tokensEntrada: resposta.tokensEntrada,
          tokensSaida: resposta.tokensSaida,
          duracaoMs: resposta.duracaoMs,
        };
      } catch (erro: unknown) {
        row = {
          id: caso.id,
          grupo: caso.grupo,
          inputHash: fixture.hash,
          fonte: "m6",
          acaoObtida: null,
          proposta: null,
          problemas: [`falha_modelo:${erro instanceof Error ? erro.name : "desconhecida"}`],
          tokensEntrada: 0,
          tokensSaida: 0,
          duracaoMs: Math.round(performance.now() - inicio),
        };
      }
      resultados.set(caso.id, row);
      artefato = {
        versao: 1,
        avaliadoEm: new Date().toISOString(),
        prompt: identidadePrompt(),
        corpusSha256: sha256,
        resultados: [...resultados.values()].filter((item) => item.fonte === "m6"),
      };
      await salvarM6(artefato);
      console.log(
        JSON.stringify({
          id: caso.id,
          status: row.problemas.length ? "divergente" : "aprovado",
          problemas: row.problemas,
        }),
      );
    }
  }
  const relatorioCompleto = relatorioM6(corpus.cenarios, [...resultados.values()]);
  const relatorio = grupo
    ? {
        ...relatorioCompleto,
        grupos: relatorioCompleto.grupos.filter((item) => item.grupo === grupo),
      }
    : relatorioCompleto;
  console.log(JSON.stringify({ modo, grupo, casoId, relatorio }));
  if (process.argv.includes("--strict") || process.argv.includes("--gate=release")) {
    const violacoes = violacoesReleaseM6(corpus.cenarios, [...resultados.values()]);
    console.log(JSON.stringify({ gate: violacoes.length ? "reprovado" : "aprovado", violacoes }));
    if (violacoes.length) process.exitCode = 1;
  }
}

await main();
