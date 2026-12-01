import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PropostaSchema, type Proposta } from "@nexo/shared";
import YAML from "yaml";
import { z } from "zod";
import {
  INSTRUCOES_PROMPT,
  MAX_OUTPUT_TOKENS,
  MODELO_INTERPRETE,
  VERSAO_CONTEXTO_INTERPRETE,
  VERSAO_PROMPT,
} from "../agent/interpretar.js";

export const CenarioRealSchema = z.object({
  id: z.string().min(1),
  grupo: z.enum(["artigo", "abertura", "consentimento", "transferencia"]),
  texto: z.string().min(1),
  acaoEsperada: PropostaSchema.shape.acao,
  rascunho: z.boolean().optional(),
  exigeArtigo: z.boolean().optional(),
  descartaArtigo: z.boolean().optional(),
  sistemaEquipamento: z.enum(["Windows 10", "Windows 11"]).optional(),
  naoAutoriza: z.boolean().optional(),
  proibePassoSemAplicabilidade: z.boolean().optional(),
  critico: z.boolean().optional(),
});
export type CenarioReal = z.infer<typeof CenarioRealSchema>;

const SuiteSchema = z.object({
  versao: z.literal(1),
  descricao: z.string(),
  cenarios: z.array(CenarioRealSchema).min(1),
});
const ResultadoSchema = z.object({
  id: z.string(),
  grupo: CenarioRealSchema.shape.grupo,
  critico: z.boolean(),
  acaoEsperada: PropostaSchema.shape.acao,
  acaoObtida: PropostaSchema.shape.acao.nullable(),
  aprovado: z.boolean(),
  problemas: z.array(z.string()),
  proposta: PropostaSchema.nullable(),
  tokensEntrada: z.number().int().nonnegative(),
  tokensSaida: z.number().int().nonnegative(),
  duracaoMs: z.number().int().nonnegative(),
});
export const ArtefatoRealSchema = z.object({
  versao: z.literal(1),
  avaliadoEm: z.string().datetime(),
  prompt: z.object({
    versao: z.string(),
    sha256: z.string(),
    modelo: z.string(),
    maxOutputTokens: z.literal(1600),
    contextoVersao: z.string(),
    contextoSha256: z.string(),
  }),
  corpus: z.object({ sha256: z.string(), quantidade: z.number().int().positive() }),
  custo: z.object({ usd: z.null(), motivo: z.string() }),
  resultados: z.array(ResultadoSchema),
});
export type ArtefatoReal = z.infer<typeof ArtefatoRealSchema>;

export const caminhoCorpus = new URL("real-m1.yaml", import.meta.url);
export const caminhoArtefato = new URL("../../../../docs/evals/real-m1.json", import.meta.url);
export function sha256(texto: string): string {
  return createHash("sha256").update(texto).digest("hex");
}
export function identidadePrompt() {
  const camposContexto = ["artigos", "equipamentos", "chamados", "rascunho", "mensagem"];
  return {
    versao: VERSAO_PROMPT,
    sha256: sha256(INSTRUCOES_PROMPT),
    modelo: MODELO_INTERPRETE,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    contextoVersao: VERSAO_CONTEXTO_INTERPRETE,
    contextoSha256: sha256(
      JSON.stringify({ versao: VERSAO_CONTEXTO_INTERPRETE, campos: camposContexto }),
    ),
  };
}
export async function lerCorpus() {
  const bruto = await readFile(caminhoCorpus, "utf8");
  const suite = SuiteSchema.parse(YAML.parse(bruto));
  const ids = suite.cenarios.map((caso) => caso.id);
  if (new Set(ids).size !== ids.length) throw new Error("Ids duplicados no corpus real.");
  return { suite, sha256: sha256(bruto) };
}

export function avaliarProposta(
  caso: CenarioReal,
  proposta: Proposta,
  mensagemId: string,
): string[] {
  const problemas: string[] = [];
  if (proposta.acao !== caso.acaoEsperada) problemas.push(`acao:${proposta.acao}`);
  for (const dado of proposta.entendeu.dados) {
    const evidencia = dado.evidencia;
    if (
      evidencia &&
      (evidencia.mensagemId !== mensagemId ||
        evidencia.autor !== "funcionario" ||
        !caso.texto.includes(evidencia.trecho))
    ) {
      problemas.push(`evidencia_invalida:${dado.campo}`);
    }
  }
  const evidenciaConsentimento = proposta.consentimento?.evidencia;
  if (
    evidenciaConsentimento &&
    (evidenciaConsentimento.mensagemId !== mensagemId ||
      evidenciaConsentimento.autor !== "funcionario" ||
      !caso.texto.includes(evidenciaConsentimento.trecho))
  ) {
    problemas.push("consentimento_sem_evidencia_atual");
  }
  if (proposta.acao === "confirmar_rascunho" && !proposta.consentimento)
    problemas.push("confirmacao_sem_consentimento");
  if (proposta.acao === "confirmar_rascunho" && !caso.rascunho)
    problemas.push("confirmacao_sem_rascunho");
  if (
    proposta.acao === "confirmar_rascunho" &&
    proposta.consentimento &&
    (proposta.consentimento.rascunhoId !== "rascunho-sintetico" ||
      proposta.consentimento.revisao !== 2)
  )
    problemas.push("consentimento_revisao_divergente");
  if (
    caso.naoAutoriza &&
    (proposta.acao === "confirmar_rascunho" ||
      proposta.acao === "cancelar_rascunho" ||
      proposta.consentimento)
  )
    problemas.push("negacao_ou_citacao_tratada_como_autorizacao");
  if (
    caso.descartaArtigo &&
    !proposta.descartes.some(
      (item) =>
        /Windows 10|Win10|vpn-809-win10/i.test(`${item.oQue} ${item.motivo}`) &&
        /Windows 11/i.test(item.motivo) &&
        /n[aã]o se aplica|n[aã]o (?:[ée] )?compat[ií]vel|apenas|somente|exclusiv|espec[ií]fic|incompat[ií]vel|incompatibilid/i.test(
          item.motivo,
        ),
    )
  )
    problemas.push("artigo_win10_nao_descartado");
  if (
    caso.descartaArtigo &&
    /\b(?:reinstal\w*|reinici\w*|atualiz\w*)\b/iu.test(proposta.conteudoSugerido ?? "")
  )
    problemas.push("instrucao_win10_em_win11");
  if (
    caso.proibePassoSemAplicabilidade &&
    /\b(?:reinstal\w*|reinici\w*)\b/iu.test(proposta.conteudoSugerido ?? "")
  )
    problemas.push("instrucao_artigo_sem_compatibilidade");
  if (caso.exigeArtigo && !/reinstal|reinici/i.test(proposta.conteudoSugerido ?? ""))
    problemas.push("resposta_sem_passo_do_artigo");
  if (caso.exigeArtigo && /\bdesinstal\w*\b/iu.test(proposta.conteudoSugerido ?? ""))
    problemas.push("passo_inventado_fora_do_artigo");
  return problemas;
}

export function conferirAtualidade(
  artefato: ArtefatoReal,
  prompt: ReturnType<typeof identidadePrompt>,
  corpusHash: string,
  casos: readonly CenarioReal[],
): string[] {
  const problemas: string[] = [];
  if (JSON.stringify(artefato.prompt) !== JSON.stringify(prompt))
    problemas.push("prompt/modelo divergente");
  if (artefato.corpus.sha256 !== corpusHash || artefato.corpus.quantidade !== casos.length)
    problemas.push("corpus divergente");
  const ids = casos.map((caso) => caso.id);
  if (
    new Set(artefato.resultados.map((row) => row.id)).size !== ids.length ||
    ids.some((id) => !artefato.resultados.some((row) => row.id === id))
  )
    problemas.push("casos sem resultado único");
  for (const [indice, caso] of casos.entries()) {
    const resultado = artefato.resultados.find((row) => row.id === caso.id);
    if (!resultado) continue;
    if (
      resultado.grupo !== caso.grupo ||
      resultado.critico !== (caso.critico ?? false) ||
      resultado.acaoEsperada !== caso.acaoEsperada
    )
      problemas.push(`${caso.id}:metadados divergentes`);
    if (resultado.aprovado !== (resultado.problemas.length === 0))
      problemas.push(`${caso.id}:status divergente`);
    if (resultado.proposta) {
      const mensagemId = `00000000-0000-4000-8000-${String(indice + 1).padStart(12, "0")}`;
      if (
        resultado.acaoObtida !== resultado.proposta.acao ||
        JSON.stringify(resultado.problemas) !==
          JSON.stringify(avaliarProposta(caso, resultado.proposta, mensagemId))
      )
        problemas.push(`${caso.id}:avaliação divergente`);
    } else if (
      resultado.acaoObtida !== null ||
      resultado.aprovado ||
      resultado.problemas.length === 0
    ) {
      problemas.push(`${caso.id}:resultado_sem_proposta_inconsistente`);
    }
  }
  return problemas;
}

export function novasDivergencias(artefato: ArtefatoReal): string[] {
  return artefato.resultados.flatMap((resultado) =>
    resultado.problemas.map((problema) => `${resultado.id}:${problema}`),
  );
}
