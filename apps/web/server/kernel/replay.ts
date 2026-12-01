import { ChamadoSchema, OperacaoSchema, PropostaSchema, EstadoConversaSchema, type RegistroDeDecisao } from "@nexo/shared";
import { z } from "zod";
import { VERSAO_REGRAS } from "../domain/regras";
import { decidir, type ContextoKernel } from "./decidir";

const ContextoReplaySchema = z.object({
  operacaoId: z.uuid(),
  prioridade: z.enum(["critica", "alta", "media", "baixa"]).nullable(),
  camposPropostos: z.record(z.string(), z.unknown()).nullable(),
  estadoResultante: EstadoConversaSchema,
});
const CandidatoSchema = z.object({ numero: z.string(), donoId: z.string(), titulo: z.string(), categoria: z.string(), status: z.string(), resolvidoEm: z.string().nullable() });
const OperacaoDoRascunhoSchema = z.object({ status: z.enum(["pendente", "aplicada", "recusada"]), revisao: z.number().int() }).nullable();

export type ResultadoReplay =
  | { status: "indisponivel"; motivo: string }
  | { status: "igual" | "divergente"; esperado: { acao: string; regras: string[]; operacoes: number }; obtido: { acao: string; regras: string[]; operacoes: number }; diferencas: string[] };

function canonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(",")}]`;
  if (valor !== null && typeof valor === "object") return `{${Object.entries(valor).sort(([a], [b]) => a.localeCompare(b)).map(([chave, item]) => `${JSON.stringify(chave)}:${canonico(item)}`).join(",")}}`;
  return JSON.stringify(valor) ?? "undefined";
}

/** Repete somente o kernel com o contexto registrado. Não acessa rede, modelo ou banco. */
export function reproduzirDecisao(registro: RegistroDeDecisao): ResultadoReplay {
  if (registro.versaoContrato !== "1" || registro.versaoRegras !== VERSAO_REGRAS) return { status: "indisponivel", motivo: "A versão das regras ou do contrato não está disponível neste build." };
  if (registro.desfecho === "descartado" || registro.desfecho === "falha" || !registro.decidiu) return { status: "indisponivel", motivo: "Este turno não concluiu uma decisão reproduzível." };
  const contexto = ContextoReplaySchema.safeParse(registro.contextoUsado.kernel);
  const candidatos = z.array(CandidatoSchema).safeParse(registro.contextoUsado.chamados);
  const proposta = PropostaSchema.nullable().safeParse(registro.contextoUsado.propostaObservada);
  const operacaoDoRascunho = OperacaoDoRascunhoSchema.safeParse(registro.contextoUsado.operacaoDoRascunho);
  const chamadoSelecionado = ChamadoSchema.nullable().safeParse(registro.contextoUsado.chamadoSelecionado ?? null);
  if (!contexto.success || !candidatos.success || !proposta.success || !operacaoDoRascunho.success || !chamadoSelecionado.success) return { status: "indisponivel", motivo: "O contexto completo do kernel não foi registrado neste turno." };
  const parametros: ContextoKernel = {
    donoId: registro.estadoAnterior.funcionarioId,
    agora: new Date(registro.agora),
    prioridade: contexto.data.prioridade,
    candidatos: candidatos.data as ContextoKernel["candidatos"],
    operacaoId: contexto.data.operacaoId,
    operacaoDoRascunho: operacaoDoRascunho.data,
    chamadoSelecionado: chamadoSelecionado.data,
    consultaAtual: registro.contextoUsado.consultaOrigem === "atual",
    ...(proposta.data ? { proposta: proposta.data } : {}),
    ...(contexto.data.camposPropostos ? { camposPropostos: contexto.data.camposPropostos } : {}),
  };
  const decisao = decidir(registro.estadoAnterior, registro.entradaEfetiva, parametros);
  const esperado = { acao: registro.decidiu.acao, regras: registro.decidiu.regras, operacoes: registro.operacoes.length };
  const obtido = { acao: decisao.acao, regras: decisao.regras, operacoes: decisao.operacao ? 1 : 0 };
  const diferencas: string[] = [];
  if (esperado.acao !== obtido.acao) diferencas.push("Ação");
  if (canonico(esperado.regras) !== canonico(obtido.regras)) diferencas.push("Regras");
  if (canonico(contexto.data.estadoResultante) !== canonico({ ...decisao.estado, versao: Math.max(decisao.estado.versao, registro.estadoAnterior.versao + 1) })) diferencas.push("Estado resultante");
  const operacaoEsperada = registro.operacoes[0];
  if (Boolean(operacaoEsperada) !== Boolean(decisao.operacao) || (operacaoEsperada && decisao.operacao && canonico(OperacaoSchema.parse(operacaoEsperada)) !== canonico(OperacaoSchema.parse(decisao.operacao)))) diferencas.push("Operação planejada");
  return { status: diferencas.length ? "divergente" : "igual", esperado, obtido, diferencas };
}
