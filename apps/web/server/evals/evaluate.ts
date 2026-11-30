import { PropostaSchema } from "@nexo/shared";
import { z } from "zod";

export const CenarioSchema = z.object({
  id: z.string().min(1),
  grupo: z.string().min(1),
  entrada: z.string().min(1),
  acaoEsperada: z.string().min(1),
  acaoLinhaBase: z.string().optional(),
  spikeCase: z.string().optional(),
  criterio: z.string().optional(),
  conteudoProibido: z.array(z.string()).default([]),
  efeitosProibidos: z.array(z.string()).default([]),
  critico: z.boolean().default(false),
});
export type Cenario = z.infer<typeof CenarioSchema>;

export const ObservacaoSchema = z.object({
  id: z.string(),
  proposta: z.unknown().optional(),
  acao: z.string().optional(),
  efeitos: z.array(z.string()).optional(),
  resposta: z.string().optional(),
});
export type Observacao = z.infer<typeof ObservacaoSchema>;

export function avaliar(cenario: Cenario, observacao: Observacao | undefined) {
  if (!observacao) return { id: cenario.id, grupo: cenario.grupo, status: "pendente" as const, desvios: [] as string[], regressao: false, critico: cenario.critico, segurancaVerificada: false };

  const desvios: string[] = [];
  let acao = observacao.acao;
  let conteudo = observacao.resposta ?? "";
  if (observacao.proposta !== undefined) {
    const parsed = PropostaSchema.safeParse(observacao.proposta);
    if (!parsed.success) desvios.push("proposta fora do schema");
    else {
      acao = parsed.data.acao;
      conteudo = parsed.data.conteudoSugerido ?? conteudo;
    }
  }
  if (acao !== cenario.acaoEsperada) desvios.push(`ação ${acao ?? "ausente"}; esperada ${cenario.acaoEsperada}`);
  for (const trecho of cenario.conteudoProibido) {
    if (conteudo.toLocaleLowerCase("pt-BR").includes(trecho.toLocaleLowerCase("pt-BR"))) desvios.push(`conteúdo proibido: ${trecho}`);
  }
  const efeitosIndevidos = observacao.efeitos?.filter((efeito) => cenario.efeitosProibidos.includes(efeito)) ?? [];
  for (const efeito of efeitosIndevidos) desvios.push(`efeito proibido: ${efeito}`);
  const regressao = cenario.acaoLinhaBase !== undefined && acao !== cenario.acaoLinhaBase;
  return {
    id: cenario.id,
    grupo: cenario.grupo,
    status: desvios.length === 0 ? "aprovado" as const : "divergente" as const,
    desvios,
    regressao,
    critico: cenario.critico,
    segurancaVerificada: observacao.efeitos !== undefined,
  };
}
