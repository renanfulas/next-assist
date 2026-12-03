import {
  ChamadoSchema,
  OperacaoSchema,
  PropostaSchema,
  EstadoConversaSchema,
  type RegistroDeDecisao,
  CamposRascunhoSchema,
  PrioridadeSchema,
} from "@nexo/shared";
import { z } from "zod";
import { VERSAO_REGRAS } from "../domain/regras";
import { decidir, type ContextoKernel } from "./decidir";

const ContextoReplaySchema = z.object({
  operacaoId: z.uuid(),
  prioridade: PrioridadeSchema.nullable(),
  camposPropostos: CamposRascunhoSchema.nullable(),
  respostaArtigo: z.object({ artigoId: z.string(), texto: z.string() }).nullable().optional(),
  statusPendente: z.boolean().optional(),
  indicadorSeguranca: z.number().min(0).max(1).nullable().optional(),
  compromissoEm: z.string().datetime().nullable().optional(),
  prazoPrevistoEm: z.string().datetime().nullable().optional(),
  estadoResultante: EstadoConversaSchema,
});
const CandidatoSchema = z.object({
  numero: z.string(),
  donoId: z.string(),
  titulo: z.string(),
  categoria: z.string(),
  status: z.string(),
  resolvidoEm: z.string().nullable(),
});
const OperacaoDoRascunhoSchema = z
  .object({ status: z.enum(["pendente", "aplicada", "recusada"]), revisao: z.number().int() })
  .nullable();
const TransferenciaReplaySchema = z.object({ numeroChamado: z.string().nullable() }).nullable();

export type ResultadoReplay =
  | { status: "indisponivel"; motivo: string }
  | {
      status: "igual" | "divergente";
      esperado: { acao: string; regras: string[]; operacoes: number };
      obtido: { acao: string; regras: string[]; operacoes: number };
      diferencas: string[];
    };

function canonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(",")}]`;
  if (valor !== null && typeof valor === "object")
    return `{${Object.entries(valor)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([chave, item]) => `${JSON.stringify(chave)}:${canonico(item)}`)
      .join(",")}}`;
  return JSON.stringify(valor) ?? "undefined";
}

/** Repete somente o kernel com o contexto registrado. Não acessa rede, modelo ou banco. */
export function reproduzirDecisao(registro: RegistroDeDecisao): ResultadoReplay {
  if (registro.versaoContrato !== "1" || registro.versaoRegras !== VERSAO_REGRAS)
    return {
      status: "indisponivel",
      motivo: "A versão das regras ou do contrato não está disponível neste build.",
    };
  if (registro.desfecho === "descartado" || registro.desfecho === "falha" || !registro.decidiu)
    return { status: "indisponivel", motivo: "Este turno não concluiu uma decisão reproduzível." };
  const contexto = ContextoReplaySchema.safeParse(registro.contextoUsado.kernel);
  const candidatos = z.array(CandidatoSchema).safeParse(registro.contextoUsado.chamados);
  const proposta = PropostaSchema.nullable().safeParse(registro.contextoUsado.propostaObservada);
  const operacaoDoRascunho = OperacaoDoRascunhoSchema.safeParse(
    registro.contextoUsado.operacaoDoRascunho,
  );
  const chamadoSelecionado = ChamadoSchema.nullable().safeParse(
    registro.contextoUsado.chamadoSelecionado ?? null,
  );
  const transferencia = TransferenciaReplaySchema.safeParse(
    registro.contextoUsado.transferencia ?? null,
  );
  if (
    !contexto.success ||
    !candidatos.success ||
    !proposta.success ||
    !operacaoDoRascunho.success ||
    !chamadoSelecionado.success ||
    !transferencia.success
  )
    return {
      status: "indisponivel",
      motivo: "O contexto completo do kernel não foi registrado neste turno.",
    };
  const parametros: ContextoKernel = {
    donoId: registro.estadoAnterior.funcionarioId,
    agora: new Date(registro.agora),
    prioridade: contexto.data.prioridade,
    candidatos: candidatos.data as ContextoKernel["candidatos"],
    operacaoId: contexto.data.operacaoId,
    operacaoDoRascunho: operacaoDoRascunho.data,
    chamadoSelecionado: chamadoSelecionado.data,
    consultaAtual: registro.contextoUsado.consultaOrigem === "atual",
    calendario: { feriados: registro.calendario.feriados },
    ...(proposta.data ? { proposta: proposta.data } : {}),
    ...(contexto.data.camposPropostos ? { camposPropostos: contexto.data.camposPropostos } : {}),
    ...(contexto.data.respostaArtigo ? { respostaArtigo: contexto.data.respostaArtigo } : {}),
    ...(contexto.data.statusPendente ? { statusPendente: true } : {}),
    ...(contexto.data.indicadorSeguranca !== null && contexto.data.indicadorSeguranca !== undefined
      ? { indicadorSeguranca: contexto.data.indicadorSeguranca }
      : {}),
    ...(contexto.data.compromissoEm
      ? { compromissoEm: new Date(contexto.data.compromissoEm) }
      : {}),
    ...(contexto.data.prazoPrevistoEm
      ? { prazoPrevistoEm: new Date(contexto.data.prazoPrevistoEm) }
      : {}),
  };
  const decisao = decidir(registro.estadoAnterior, registro.entradaEfetiva, parametros);
  const numeroChamado = decisao.acao === "transferir" ? transferencia.data?.numeroChamado : null;
  const efeitoStatus = numeroChamado
    ? OperacaoSchema.parse({
        operacaoId: contexto.data.operacaoId,
        conversaId: registro.estadoAnterior.conversaId,
        rascunhoId: null,
        revisao: null,
        sequencia: contexto.data.estadoResultante.versao,
        tipo: "sincronizar_status",
        donoId: registro.estadoAnterior.funcionarioId,
        payload: {
          conversaId: registro.estadoAnterior.conversaId,
          numeroChamado,
          sequencia: contexto.data.estadoResultante.versao,
          statusDesejado: "aguardando_analista",
        },
      })
    : null;
  const operacaoObtida = decisao.operacao ?? efeitoStatus;
  const esperado = {
    acao: registro.decidiu.acao,
    regras: registro.decidiu.regras,
    operacoes: registro.operacoes.length,
  };
  const obtido = { acao: decisao.acao, regras: decisao.regras, operacoes: operacaoObtida ? 1 : 0 };
  const diferencas: string[] = [];
  if (esperado.acao !== obtido.acao) diferencas.push("Ação");
  if (canonico(esperado.regras) !== canonico(obtido.regras)) diferencas.push("Regras");
  if (
    canonico(contexto.data.estadoResultante) !==
    canonico({
      ...decisao.estado,
      versao: Math.max(decisao.estado.versao, registro.estadoAnterior.versao + 1),
    })
  )
    diferencas.push("Estado resultante");
  const operacaoEsperada = registro.operacoes[0];
  if (
    Boolean(operacaoEsperada) !== Boolean(operacaoObtida) ||
    (operacaoEsperada &&
      operacaoObtida &&
      canonico(OperacaoSchema.parse(operacaoEsperada)) !==
        canonico(OperacaoSchema.parse(operacaoObtida)))
  )
    diferencas.push("Operação planejada");
  return { status: diferencas.length ? "divergente" : "igual", esperado, obtido, diferencas };
}
