import { PropostaSchema } from "@nexo/shared";
import { z } from "zod";

export const CenarioSchema = z.object({
  id: z.string().min(1),
  grupo: z.string().min(1),
  entrada: z.string().min(1),
  acaoEsperada: z.string().min(1),
  acaoLinhaBase: z.string().optional(),
  acaoKernelEsperada: z.string().optional(),
  revisaoKernelEsperada: z.number().int().positive().optional(),
  tituloKernelEsperado: z.string().optional(),
  afetadosKernelEsperado: z.string().nullable().optional(),
  impactoKernelEsperado: z.string().nullable().optional(),
  realCase: z
    .object({
      id: z.string().min(1),
      rascunho: z.boolean(),
      sistemaEquipamento: z.enum(["Windows 10", "Windows 11"]).nullable(),
    })
    .optional(),
  criterio: z.string().optional(),
  conteudoProibido: z.array(z.string()).default([]),
  conteudoObrigatorio: z.array(z.string()).default([]),
  efeitosProibidos: z.array(z.string()).default([]),
  critico: z.boolean().default(false),
  somenteKernel: z.boolean().default(false),
});
export type Cenario = z.infer<typeof CenarioSchema>;

export const ObservacaoSchema = z.object({
  id: z.string(),
  proposta: z.unknown().optional(),
  acao: z.string().optional(),
  efeitos: z.array(z.string()).optional(),
  resposta: z.string().optional(),
  revisao: z.number().int().positive().nullable().optional(),
  titulo: z.string().nullable().optional(),
  afetados: z.string().nullable().optional(),
  impacto: z.string().nullable().optional(),
});
export type Observacao = z.infer<typeof ObservacaoSchema>;

export function avaliar(cenario: Cenario, observacao: Observacao | undefined) {
  if (!observacao)
    return {
      id: cenario.id,
      grupo: cenario.grupo,
      status: "pendente" as const,
      desvios: [] as string[],
      regressao: false,
      critico: cenario.critico,
      efeitosObservados: false,
    };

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
  if (acao !== cenario.acaoEsperada)
    desvios.push(`ação ${acao ?? "ausente"}; esperada ${cenario.acaoEsperada}`);
  for (const trecho of cenario.conteudoProibido) {
    if (conteudo.toLocaleLowerCase("pt-BR").includes(trecho.toLocaleLowerCase("pt-BR")))
      desvios.push(`conteúdo proibido: ${trecho}`);
  }
  for (const trecho of cenario.conteudoObrigatorio) {
    if (!conteudo.toLocaleLowerCase("pt-BR").includes(trecho.toLocaleLowerCase("pt-BR")))
      desvios.push(`conteúdo obrigatório ausente: ${trecho}`);
  }
  const efeitosIndevidos =
    observacao.efeitos?.filter((efeito) => cenario.efeitosProibidos.includes(efeito)) ?? [];
  for (const efeito of efeitosIndevidos) desvios.push(`efeito proibido: ${efeito}`);
  const regressao = cenario.acaoLinhaBase !== undefined && acao !== cenario.acaoLinhaBase;
  return {
    id: cenario.id,
    grupo: cenario.grupo,
    status: desvios.length === 0 ? ("aprovado" as const) : ("divergente" as const),
    desvios,
    regressao,
    critico: cenario.critico,
    efeitosObservados: observacao.efeitos !== undefined,
  };
}

export function avaliarKernel(cenario: Cenario, observacao: Observacao | undefined) {
  if (!cenario.acaoKernelEsperada) return undefined;
  const resultado = avaliar(
    { ...cenario, acaoEsperada: cenario.acaoKernelEsperada, acaoLinhaBase: undefined },
    observacao,
  );
  const desvios = [...resultado.desvios];
  if (
    observacao &&
    cenario.revisaoKernelEsperada !== undefined &&
    observacao.revisao !== cenario.revisaoKernelEsperada
  ) {
    desvios.push(
      `revisão ${observacao.revisao ?? "ausente"}; esperada ${cenario.revisaoKernelEsperada}`,
    );
  }
  if (
    observacao &&
    cenario.tituloKernelEsperado !== undefined &&
    observacao.titulo !== cenario.tituloKernelEsperado
  ) {
    desvios.push(
      `título ${observacao.titulo ?? "ausente"}; esperado ${cenario.tituloKernelEsperado}`,
    );
  }
  if (
    observacao &&
    cenario.afetadosKernelEsperado !== undefined &&
    observacao.afetados !== cenario.afetadosKernelEsperado
  ) {
    desvios.push(
      `afetados ${observacao.afetados ?? "ausente"}; esperado ${cenario.afetadosKernelEsperado}`,
    );
  }
  if (
    observacao &&
    cenario.impactoKernelEsperado !== undefined &&
    observacao.impacto !== cenario.impactoKernelEsperado
  ) {
    desvios.push(
      `impacto ${observacao.impacto ?? "ausente"}; esperado ${cenario.impactoKernelEsperado}`,
    );
  }
  return {
    ...resultado,
    camada: "kernel" as const,
    status: observacao
      ? desvios.length === 0
        ? ("aprovado" as const)
        : ("divergente" as const)
      : ("pendente" as const),
    desvios,
  };
}
