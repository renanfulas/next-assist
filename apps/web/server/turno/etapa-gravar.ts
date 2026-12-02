import {
  EstadoConversaSchema,
  OperacaoSchema,
  RegistroDeDecisaoSchema,
  type EstadoConversa,
  type Operacao,
  type RegistroDeDecisao,
} from "@nexo/shared";
import type { PoolClient } from "pg";
import { z } from "zod";
import { VERSAO_PROMPT } from "../agent/interpretar";
import { planejarTransferencia } from "../domain/atendimento-humano";
import { FUSO_ATENDIMENTO } from "../domain/calendario";
import { VERSAO_REGRAS } from "../domain/regras";
import { preverAtendimento } from "../domain/vencimento";
import { getWebPool } from "../infra/db";
import { lerOpcaoDeAfetados } from "../kernel/opcoes-rapidas";
import { redigirResposta, type Resposta } from "../redacao/respostas";
import type { ContextoTurno } from "./etapa-contexto";
import type { TurnoDecidido } from "./etapa-decidir";
import type { Interpretado } from "./etapa-interpretar";
import { COLUNAS_OPERACAO, evento, OperacaoRowSchema, operacaoDaLinha } from "./eventos";
import { notificarConversa } from "./sinais";

const PEDIDO_DE_CONSULTA =
  /(?:consultar|ver|acompanhar|status|prazo|vencid\w*)\b.{0,60}\bchamados?\b|\bmeus chamados\b/iu;

type Efeitos = {
  resposta: Resposta;
  operacaoRegistrada: Operacao | null;
  operacaoParaEnviar: string | null;
  respostaJaPublicada: boolean;
  transferencia: unknown;
};

/** Atualiza a conversa, grava eventos do funcionário e registra a operação autorizada. */
async function aplicarDecisao(
  client: PoolClient,
  contexto: ContextoTurno,
  decidido: TurnoDecidido,
  estadoFinal: EstadoConversa,
): Promise<Efeitos> {
  const { conversaId, turnoId, entrada, anterior, agora } = contexto;
  const { decisao, chamadoSelecionado, prioridade } = decidido;
  const chamados = contexto.consulta.chamados;
  const funcionario = { papel: "funcionario", id: anterior.funcionarioId };
  const efeitos: Efeitos = {
    resposta: decisao.resposta,
    operacaoRegistrada: decisao.operacao,
    operacaoParaEnviar: null,
    respostaJaPublicada: false,
    transferencia: null,
  };

  // Chamado em foco e transferência planejada.
  const foco =
    entrada.tipo === "selecionar_chamado" && chamadoSelecionado && decisao.acao !== "rejeitar"
      ? chamadoSelecionado.numero
      : contexto.focoAnterior;
  const chamadoFoco = chamados.find((item) => item.numero === foco);
  const plano =
    decisao.acao === "transferir"
      ? planejarTransferencia({
          regraIds: decisao.regras,
          prioridade: chamadoFoco?.prioridade ?? prioridade,
          numeroChamado: foco,
        })
      : null;
  efeitos.transferencia = plano
    ? {
        nivel: plano.nivel,
        motivo: plano.motivo,
        numeroChamado: foco,
        transferidoEm: agora.toISOString(),
        previsaoEm: chamadoFoco
          ? (preverAtendimento({
              prioridade: chamadoFoco.prioridade,
              transferidoEm: agora,
              calendario: contexto.calendario,
            })?.toISOString() ?? null)
          : null,
      }
    : contexto.transferenciaAnterior;
  await client.query(
    "UPDATE conversas SET versao=$2,estado=$3,chamado_foco=$4,transferencia=$5,atualizada_em=now() WHERE id=$1",
    [conversaId, estadoFinal.versao, estadoFinal, foco, efeitos.transferencia],
  );

  // O que o funcionário fez neste turno.
  if (entrada.tipo === "mensagem") {
    await evento(
      client,
      conversaId,
      estadoFinal.versao,
      "MensagemRecebida",
      { texto: entrada.texto, clienteId: entrada.clienteId },
      funcionario,
    );
    if (PEDIDO_DE_CONSULTA.test(entrada.texto)) {
      await evento(
        client,
        conversaId,
        estadoFinal.versao,
        "ConsultaSolicitada",
        { origem: "mensagem", clienteId: entrada.clienteId },
        funcionario,
      );
    }
  }
  if (
    entrada.tipo === "resposta_rapida" &&
    decisao.acao !== "rejeitar" &&
    decisao.acao !== "pausado"
  ) {
    const opcao = lerOpcaoDeAfetados(entrada.opcaoId);
    if (opcao) {
      await evento(
        client,
        conversaId,
        estadoFinal.versao,
        "RespostaRapidaSelecionada",
        { texto: opcao.texto, opcaoId: entrada.opcaoId, clienteId: entrada.clienteId },
        funcionario,
      );
    }
  }

  // Uma operação por revisão confirmada: a repetição converge para a existente.
  if (decisao.operacao) {
    const op = decisao.operacao;
    const inserida = await client.query(
      "INSERT INTO operacoes(id,conversa_id,turno_id,tipo,dono_id,payload,status,rascunho_id,revisao) VALUES($1,$2,$3,$4,$5,$6,'pendente',$7,$8) ON CONFLICT(conversa_id,rascunho_id,revisao) DO NOTHING RETURNING id",
      [
        op.operacaoId,
        conversaId,
        turnoId,
        op.tipo,
        op.donoId,
        op.payload,
        op.rascunhoId,
        op.revisao,
      ],
    );
    efeitos.respostaJaPublicada = inserida.rowCount === 0;
    const existente = OperacaoRowSchema.parse(
      (
        await client.query(
          `SELECT ${COLUNAS_OPERACAO} FROM operacoes WHERE conversa_id=$1 AND rascunho_id=$2 AND revisao=$3`,
          [conversaId, op.rascunhoId, op.revisao],
        )
      ).rows[0],
    );
    efeitos.operacaoRegistrada = operacaoDaLinha(existente);
    if (existente.status === "pendente") efeitos.operacaoParaEnviar = existente.id;
    if (existente.status === "aplicada") {
      const recibo = z.object({ numeroChamado: z.string() }).safeParse(existente.recibo);
      if (recibo.success) {
        efeitos.resposta = {
          codigo: "chamado_ja_confirmado",
          numeroChamado: recibo.data.numeroChamado,
        };
      }
    }
  }

  // Transferência com chamado em foco sincroniza o status no legado.
  if (plano?.sincronizarChamado && foco) {
    const statusOp = OperacaoSchema.parse({
      operacaoId: decidido.operacaoId,
      conversaId,
      rascunhoId: null,
      revisao: null,
      sequencia: estadoFinal.versao,
      tipo: "sincronizar_status",
      donoId: anterior.funcionarioId,
      payload: {
        conversaId,
        numeroChamado: foco,
        sequencia: estadoFinal.versao,
        statusDesejado: "aguardando_analista",
      },
    });
    await client.query(
      "INSERT INTO operacoes(id,conversa_id,turno_id,tipo,dono_id,payload,status,sequencia) VALUES($1,$2,$3,'sincronizar_status',$4,$5,'pendente',$6) ON CONFLICT (conversa_id,sequencia) WHERE sequencia IS NOT NULL DO NOTHING",
      [
        statusOp.operacaoId,
        conversaId,
        turnoId,
        statusOp.donoId,
        statusOp.payload,
        statusOp.sequencia,
      ],
    );
    efeitos.operacaoRegistrada = statusOp;
    efeitos.operacaoParaEnviar = statusOp.operacaoId;
  }
  return efeitos;
}

function montarRegistro(
  contexto: ContextoTurno,
  interpretado: Interpretado,
  decidido: TurnoDecidido,
  estadoFinal: EstadoConversa,
  descartado: boolean,
  efeitos: Efeitos | null,
): RegistroDeDecisao {
  const { consulta, artigos, equipamentos, descartesDoCodigo, ms, agora } = contexto;
  const { interpretacao } = interpretado;
  const { falha } = decidido;
  const { decisao, proposta, extracao, kernel } = decidido;
  const operacaoRegistrada = efeitos?.operacaoRegistrada ?? null;
  return RegistroDeDecisaoSchema.parse({
    turnoId: contexto.turnoId,
    versaoContrato: "1",
    versaoRegras: VERSAO_REGRAS,
    versaoPrompt: interpretacao ? VERSAO_PROMPT : null,
    modelo: interpretacao?.modelo ?? null,
    estadoAnterior: contexto.anterior,
    entradaEfetiva: contexto.entrada,
    agora: agora.toISOString(),
    calendario: { fuso: FUSO_ATENDIMENTO, feriados: [...contexto.calendario.feriados] },
    contextoUsado: {
      artigos,
      equipamentos,
      chamados: consulta.chamados,
      consultaFalhou: consulta.origem === "indisponivel",
      consultaOrigem: consulta.origem,
      consultaEm: consulta.consultadoEm,
      chamadoSelecionado: decidido.chamadoSelecionado,
      transferencia: efeitos?.transferencia ?? null,
      propostaObservada: proposta ?? null,
      evidencias: extracao ?? null,
      operacaoDoRascunho: contexto.operacaoDoRascunho,
      kernel: {
        operacaoId: operacaoRegistrada?.operacaoId ?? decidido.operacaoId,
        prioridade: decidido.prioridade,
        camposPropostos: kernel.camposPropostos,
        respostaArtigo: kernel.respostaArtigo,
        statusPendente: contexto.statusPendente,
        indicadorSeguranca: kernel.indicadorSeguranca,
        compromissoEm: kernel.compromissoEm?.toISOString() ?? null,
        prazoPrevistoEm: kernel.prazoPrevistoEm?.toISOString() ?? null,
        estadoResultante: estadoFinal,
      },
    },
    desfecho: descartado
      ? "descartado"
      : falha
        ? "falha"
        : decisao.acao === "rejeitar"
          ? "rejeitado"
          : "decidido",
    entendeu: proposta?.entendeu ?? null,
    consultou: [
      {
        etapa: "central_de_ajuda",
        resumo: `${artigos.length} artigos consultados`,
        ms: ms.artigos,
      },
      {
        etapa: "equipamentos",
        resumo: `${equipamentos.length} equipamentos do funcionário`,
        ms: ms.equipamentos,
      },
      {
        etapa: "chamados",
        resumo:
          consulta.origem === "indisponivel"
            ? "Consulta de chamados indisponível"
            : `${consulta.chamados.length} chamados do funcionário (${consulta.origem})`,
        ms: ms.chamados,
      },
    ],
    descartes: [
      ...descartesDoCodigo,
      ...(proposta?.descartes ?? []).filter(
        (item) => !descartesDoCodigo.some((descarte) => descarte.oQue === item.oQue),
      ),
    ],
    decidiu: descartado ? null : { acao: decisao.acao, regras: decisao.regras },
    correcoes: decidido.correcao ? [decidido.correcao] : [],
    seguranca: decidido.seguranca,
    contrafactuais: decidido.contrafactuais,
    custo: {
      tokensEntrada: interpretacao?.tokensEntrada ?? 0,
      tokensSaida: interpretacao?.tokensSaida ?? 0,
      cacheados: 0,
      usd: null,
    },
    latencia: {
      total: Math.round(performance.now() - contexto.inicio),
      artigos: ms.artigos,
      equipamentos: ms.equipamentos,
      chamados: ms.chamados,
      modelo: interpretacao?.duracaoMs ?? 0,
    },
    origem: {
      acao: "Regra",
      seguranca: "Regra",
      contrafactuais: "Regra",
      ...(proposta ? { entendeu: "IA" as const } : {}),
    },
    operacoes: descartado || !operacaoRegistrada ? [] : [operacaoRegistrada],
    recibos: [],
  });
}

/**
 * Etapa 4: grava a decisão numa transação. Se outra entrada mudou a conversa enquanto este turno
 * decidia, o turno é descartado e só o registro fica. Devolve a operação pendente a executar.
 */
export async function gravarTurno(
  contexto: ContextoTurno,
  interpretado: Interpretado,
  decidido: TurnoDecidido,
): Promise<string | null> {
  const { conversaId, turnoId, anterior } = contexto;
  const { decisao } = decidido;
  const client = await getWebPool().connect();
  try {
    await client.query("BEGIN");
    const atual = await client.query("SELECT versao,estado FROM conversas WHERE id=$1 FOR UPDATE", [
      conversaId,
    ]);
    const descartado = z.number().int().parse(atual.rows[0]?.versao) !== anterior.versao;
    const estadoFinal = descartado
      ? EstadoConversaSchema.parse(atual.rows[0]?.estado)
      : { ...decisao.estado, versao: Math.max(decisao.estado.versao, anterior.versao + 1) };
    const efeitos = descartado
      ? null
      : await aplicarDecisao(client, contexto, decidido, estadoFinal);

    const registro = montarRegistro(
      contexto,
      interpretado,
      decidido,
      estadoFinal,
      descartado,
      efeitos,
    );
    await evento(
      client,
      conversaId,
      estadoFinal.versao,
      "DecisaoRegistrada",
      { registro },
      { papel: "sistema" },
    );
    // A resposta é redigida depois da decisão e só uma vez por revisão confirmada.
    if (efeitos && decisao.acao !== "pausado" && !efeitos.respostaJaPublicada) {
      await evento(
        client,
        conversaId,
        estadoFinal.versao,
        "RespostaPublicada",
        { texto: redigirResposta(efeitos.resposta) },
        { papel: "assistente" },
      );
    }
    await client.query("UPDATE turnos SET status='concluido' WHERE id=$1", [turnoId]);
    await client.query("COMMIT");
    notificarConversa(conversaId);
    return efeitos?.operacaoParaEnviar ?? null;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
