import { randomUUID } from "node:crypto";
import type { CamposRascunho, Chamado, Proposta } from "@nexo/shared";
import { contrafactuaisPrioridade, type Contrafactual } from "../domain/contrafactuais";
import { avaliarDuplicidade } from "../domain/duplicidade";
import { extrairDadosDaProposta, type ExtracaoProposta } from "../domain/evidencia";
import { classificarPrioridade, type Prioridade } from "../domain/prioridade";
import { validarRascunho } from "../domain/rascunho";
import { avaliarSeguranca, type AvaliacaoSeguranca } from "../domain/seguranca";
import { avaliarVencimento } from "../domain/vencimento";
import { decidir, type ContextoKernel, type Decisao } from "../kernel/decidir";
import type { Resposta } from "../redacao/respostas";
import { respostaDeArtigo } from "./contexto-artigos";
import { extrairCompromisso } from "./contexto-compromisso";
import { correcaoDaProposta } from "./correcao";
import type { ContextoTurno } from "./etapa-contexto";
import type { Falha, Interpretado } from "./etapa-interpretar";

/** A decisão do kernel, ou a recusa do orquestrador quando falta contexto para decidir. */
export type DecisaoTurno = Omit<Decisao, "resposta"> & { resposta: Resposta };

export type TurnoDecidido = {
  decisao: DecisaoTurno;
  falha: Falha | null;
  proposta: Proposta | undefined;
  extracao: ExtracaoProposta | null;
  prioridade: Prioridade | null;
  chamadoSelecionado: Chamado | null;
  operacaoId: string;
  /** O que o kernel recebeu além do estado, para o Registro de Decisão. */
  kernel: Required<
    Pick<
      ContextoKernel,
      "respostaArtigo" | "indicadorSeguranca" | "compromissoEm" | "prazoPrevistoEm"
    >
  > & { camposPropostos: CamposRascunho | null };
  correcao: ReturnType<typeof correcaoDaProposta>;
  seguranca: AvaliacaoSeguranca | null;
  contrafactuais: Contrafactual[];
};

/** Etapa 3: o código prepara o contexto do kernel e o kernel decide. Sem banco nem rede. */
export function decidirTurno(contexto: ContextoTurno, interpretado: Interpretado): TurnoDecidido {
  const { entrada, anterior, agora, consulta, operacaoDoRascunho } = contexto;
  const { interpretacao } = interpretado;
  // A falha do modelo prevalece sobre a da consulta, como na ordem em que acontecem.
  const falha: Falha | null =
    interpretado.falha ??
    (consulta.origem === "indisponivel" ? { codigo: "consulta_indisponivel" } : null);
  const chamados = consulta.chamados;
  const proposta = interpretacao?.proposta;
  const mensagem = entrada.tipo === "mensagem" ? entrada : null;

  // Dados verificados da mensagem atual e prioridade calculada pela matriz.
  const extracao =
    proposta && mensagem
      ? extrairDadosDaProposta(proposta, [
          { id: mensagem.clienteId, autor: "funcionario", texto: mensagem.texto },
        ])
      : null;
  const rascunhoBase = operacaoDoRascunho?.status === "aplicada" ? null : anterior.rascunho;
  const impacto = extracao?.impacto ?? rascunhoBase?.campos.impacto ?? null;
  const urgencia = extracao?.urgencia ?? rascunhoBase?.campos.urgencia ?? null;
  const classificacao = impacto && urgencia ? classificarPrioridade(impacto, urgencia) : null;
  const camposPropostos: CamposRascunho | undefined =
    extracao && Object.keys(extracao.campos).length > 0
      ? {
          ...extracao.campos,
          impacto,
          urgencia,
          prioridade: classificacao?.prioridade ?? null,
          criadoEm: rascunhoBase?.campos.criadoEm ?? agora.toISOString(),
        }
      : undefined;
  const prioridade =
    classificacao?.prioridade ??
    (rascunhoBase ? (anterior.rascunho?.campos.prioridade ?? null) : null);

  // Chamado em foco, orientação aplicável, compromisso e prazo.
  const numeroContexto =
    entrada.tipo === "selecionar_chamado" ? entrada.numeroChamado : contexto.focoAnterior;
  const chamadoSelecionado = numeroContexto
    ? (chamados.find((chamado) => chamado.numero === numeroContexto) ?? null)
    : null;
  const respostaArtigo = mensagem ? respostaDeArtigo(contexto.artigos, mensagem.texto) : null;
  const indicadorSeguranca = proposta
    ? avaliarSeguranca({
        confiancaModelo: proposta.sinais.confianca,
        extracao,
        camposObrigatoriosFaltando: [],
        candidatosAmbiguos: 0,
        propostaCorrigida: false,
        decisaoRejeitada: false,
      }).valor
    : null;
  const compromissoEm = mensagem ? extrairCompromisso(mensagem.texto, agora) : null;
  const prazoPrevistoEm = chamadoSelecionado
    ? avaliarVencimento({ chamado: chamadoSelecionado, agora, calendario: { feriados: [] } })
        .prazoAtualEm
    : null;

  // Confirmação exige leitura atual do legado e uma interpretação disponível.
  const tentaConfirmar =
    entrada.tipo === "confirmar_rascunho" || proposta?.acao === "confirmar_rascunho";
  const podeDecidir = !((consulta.origem !== "atual" || falha) && tentaConfirmar);
  const operacaoId = randomUUID();
  const kernel = {
    donoId: anterior.funcionarioId,
    agora,
    prioridade,
    operacaoId,
    operacaoDoRascunho,
    respostaArtigo,
    statusPendente: contexto.statusPendente,
    indicadorSeguranca,
    compromissoEm,
    prazoPrevistoEm,
    consultaAtual: consulta.origem === "atual",
  };
  let decisao: DecisaoTurno = podeDecidir
    ? decidir(anterior, entrada, {
        ...kernel,
        candidatos: chamados,
        chamadoSelecionado,
        ...(proposta ? { proposta } : {}),
        ...(camposPropostos ? { camposPropostos } : {}),
      })
    : {
        estado: anterior,
        acao: "rejeitar",
        resposta: falha ?? { codigo: "contexto_indisponivel" },
        regras: [],
        operacao: null,
      };
  if (falha && !interpretacao && mensagem) {
    decisao = { ...decisao, acao: "rejeitar", resposta: falha, operacao: null, estado: anterior };
  }

  // Transparência: correção da proposta, indicador de segurança e contrafactuais.
  const correcao = correcaoDaProposta(proposta, decisao);
  const rascunhoDecidido = decisao.estado.rascunho;
  const validacao = rascunhoDecidido
    ? validarRascunho(rascunhoDecidido.campos, rascunhoDecidido.campos.prioridade ?? null)
    : null;
  const faltando = validacao && !validacao.pronto ? validacao.faltando : [];
  const duplicidade =
    validacao?.pronto && decisao.regras.includes("duplicidade.ambigua")
      ? avaliarDuplicidade({
          donoId: anterior.funcionarioId,
          titulo: validacao.chamado.titulo,
          categoria: validacao.chamado.categoria,
          chamados,
          agora,
        })
      : null;
  const candidatosAmbiguos =
    duplicidade?.acao === "esclarecer" ? duplicidade.numerosPossiveis.length : 0;
  const seguranca = proposta
    ? avaliarSeguranca({
        confiancaModelo: proposta.sinais.confianca,
        extracao,
        camposObrigatoriosFaltando: faltando,
        candidatosAmbiguos,
        propostaCorrigida: correcao !== null,
        decisaoRejeitada: decisao.acao === "rejeitar",
      })
    : null;
  const contrafactuais = contrafactuaisPrioridade({
    impacto,
    urgencia,
    inicio: agora,
    calendario: { feriados: [] },
  });

  return {
    decisao,
    falha,
    proposta,
    extracao,
    prioridade,
    chamadoSelecionado,
    operacaoId,
    kernel: {
      respostaArtigo,
      indicadorSeguranca,
      compromissoEm,
      prazoPrevistoEm,
      camposPropostos: camposPropostos ?? null,
    },
    correcao,
    seguranca,
    contrafactuais,
  };
}
