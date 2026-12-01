import { randomUUID } from "node:crypto";
import {
  EntradaSchema,
  EstadoConversaSchema,
  OperacaoSchema,
  RegistroDeDecisaoSchema,
  PrioridadeSchema,
  type EstadoConversa,
} from "@nexo/shared";
import { z } from "zod";
import { interpretar, VERSAO_PROMPT } from "../agent/interpretar";
import { VERSAO_REGRAS } from "../domain/regras";
import { FUSO_ATENDIMENTO } from "../domain/calendario";
import { extrairDadosDaProposta } from "../domain/evidencia";
import { avaliarSeguranca } from "../domain/seguranca";
import { contrafactuaisPrioridade } from "../domain/contrafactuais";
import { avaliarDuplicidade } from "../domain/duplicidade";
import { validarRascunho } from "../domain/rascunho";
import { classificarPrioridade, type Impacto, type Urgencia } from "../domain/prioridade";
import { decidir, type Decisao } from "../kernel/decidir";
import { redigirResposta, type Resposta, type RespostaTurno } from "../redacao/respostas";
import { lerOpcaoDeAfetados } from "../kernel/opcoes-rapidas";
import { getLockPool, getWebPool } from "../infra/db";
import { ErroDefinitivo, executarOperacao } from "../infra/tickets";
import { consultarChamados, invalidarCacheChamados } from "../infra/cache-chamados";
import { avaliarVencimento, preverAtendimento } from "../domain/vencimento";
import { planejarTransferencia } from "../domain/atendimento-humano";
import { notificarConversa } from "./sinais";
import { prepararArtigos, respostaDeArtigo } from "./contexto-artigos";
import { extrairCompromisso } from "./contexto-compromisso";
import { correcaoDaProposta } from "./correcao";

const TurnoRowSchema = z.object({ id: z.string(), entrada: EntradaSchema, status: z.string() });
const ArtigoRowSchema = z.object({
  id: z.string(),
  titulo: z.string(),
  corpo: z.string(),
  aplica_a: z.unknown(),
});
const EquipamentoRowSchema = z.object({
  id: z.string(),
  tipo: z.string(),
  modelo: z.string(),
  sistema: z.string(),
});
const OperacaoRowSchema = z.object({
  id: z.string().uuid(),
  conversa_id: z.string(),
  turno_id: z.string().nullable(),
  tipo: OperacaoSchema.shape.tipo,
  dono_id: z.string(),
  payload: z.record(z.string(), z.unknown()),
  status: z.string(),
  rascunho_id: z.string().nullable(),
  revisao: z.number().int().nullable(),
  sequencia: z.number().int().nullable(),
  recibo: z.unknown().nullable(),
});

async function evento(
  client: { query: (sql: string, values: unknown[]) => Promise<unknown> },
  conversaId: string,
  versao: number,
  tipo: string,
  dados: Record<string, unknown>,
  ator: Record<string, unknown>,
): Promise<void> {
  await client.query(
    "INSERT INTO eventos(conversa_id,versao,tipo,dados,ator) VALUES ($1,$2,$3,$4,$5)",
    [conversaId, versao, tipo, dados, ator],
  );
}

async function registrarProgresso(
  conversaId: string,
  versao: number,
  turnoId: string,
  etapa: string,
  resumo: string,
): Promise<void> {
  await evento(
    getWebPool(),
    conversaId,
    versao,
    "ProgressoRegistrado",
    { turnoId, etapa, resumo },
    { papel: "sistema" },
  );
  notificarConversa(conversaId);
}

function prioridadeDoRascunho(estado: EstadoConversa) {
  const parsed = PrioridadeSchema.safeParse(estado.rascunho?.campos.prioridade);
  return parsed.success ? parsed.data : null;
}

async function processarUm(conversaId: string, turnoId: string): Promise<void> {
  const pool = getWebPool();
  const inicio = performance.now();
  const inicioArtigos = performance.now();
  const [turnoResult, conversaResult, artigosMedidos] = await Promise.all([
    pool.query("SELECT id,entrada,status FROM turnos WHERE id=$1 AND conversa_id=$2", [
      turnoId,
      conversaId,
    ]),
    pool.query("SELECT estado,chamado_foco,transferencia FROM conversas WHERE id=$1", [conversaId]),
    pool
      .query("SELECT id,titulo,corpo,aplica_a FROM artigos ORDER BY id LIMIT 8")
      .then((result) => ({ result, ms: Math.round(performance.now() - inicioArtigos) })),
  ]);
  const turno = TurnoRowSchema.parse(turnoResult.rows[0]);
  if (turno.status !== "pendente") return;
  const anterior = EstadoConversaSchema.parse(conversaResult.rows[0]?.estado);
  const inicioEquipamentos = performance.now();
  const equipamentosResult = await pool.query(
    "SELECT id,tipo,modelo,sistema FROM equipamentos WHERE usuario_id=$1 ORDER BY id LIMIT 8",
    [anterior.funcionarioId],
  );
  const msEquipamentos = Math.round(performance.now() - inicioEquipamentos);
  const equipamentos = equipamentosResult.rows.map((row: unknown) =>
    EquipamentoRowSchema.parse(row),
  );
  const operacaoResult = anterior.rascunho
    ? await pool.query(
        "SELECT status,revisao FROM operacoes WHERE conversa_id=$1 AND rascunho_id=$2 ORDER BY revisao DESC LIMIT 1",
        [conversaId, anterior.rascunho.id],
      )
    : null;
  const operacaoDoRascunho = operacaoResult?.rows[0]
    ? z
        .object({ status: z.enum(["pendente", "aplicada", "recusada"]), revisao: z.number().int() })
        .parse(operacaoResult.rows[0])
    : null;
  const artigosOriginais = artigosMedidos.result.rows
    .map((row: unknown) => ArtigoRowSchema.parse(row))
    .map((row) => ({ id: row.id, titulo: row.titulo, corpo: row.corpo, aplicaA: row.aplica_a }));
  const { artigos, descartes: descartesDoCodigo } = prepararArtigos(
    artigosOriginais,
    equipamentos,
    turno.entrada.tipo === "mensagem" ? turno.entrada.texto : "",
  );
  await registrarProgresso(
    conversaId,
    anterior.versao,
    turnoId,
    "contexto",
    `Consultou ${artigos.length} artigos e ${equipamentos.length} equipamentos`,
  );
  const agora = new Date();
  const inicioChamados = performance.now();
  const exigeRevalidacao =
    turno.entrada.tipo === "selecionar_chamado" ||
    turno.entrada.tipo === "confirmar_rascunho" ||
    (turno.entrada.tipo === "mensagem" &&
      /^(?:sim,?\s*)?(?:pode\s+(?:criar|abrir)|confirmo)/iu.test(turno.entrada.texto.trim()));
  const consulta = await consultarChamados(anterior.funcionarioId, agora, exigeRevalidacao);
  const chamados = consulta.chamados;
  let interpretacao: Awaited<ReturnType<typeof interpretar>> | null = null;
  let falha: RespostaTurno | null = null;
  const msChamados = Math.round(performance.now() - inicioChamados);
  if (consulta.origem === "indisponivel") falha = { codigo: "consulta_indisponivel" };
  await registrarProgresso(
    conversaId,
    anterior.versao,
    turnoId,
    "chamados",
    consulta.origem === "indisponivel"
      ? "Consulta de chamados indisponível"
      : `${chamados.length} chamados seus (${consulta.origem === "cache" ? "dados anteriores" : "consulta atual"})`,
  );
  if (turno.entrada.tipo === "mensagem" && anterior.estado === "agent") {
    try {
      interpretacao = await interpretar(
        { clienteId: turno.entrada.clienteId, texto: turno.entrada.texto },
        anterior,
        artigos,
        chamados,
        equipamentos,
      );
    } catch {
      falha = { codigo: "interpretacao_indisponivel" };
    }
    await registrarProgresso(
      conversaId,
      anterior.versao,
      turnoId,
      "interprete",
      interpretacao ? "Interpretou a mensagem" : "Interpretação indisponível",
    );
  }
  const proposta = interpretacao?.proposta;
  const extracao =
    proposta && turno.entrada.tipo === "mensagem"
      ? extrairDadosDaProposta(proposta, [
          { id: turno.entrada.clienteId, autor: "funcionario", texto: turno.entrada.texto },
        ])
      : null;
  const rascunhoBase = operacaoDoRascunho?.status === "aplicada" ? null : anterior.rascunho;
  const impactoAnterior = z
    .enum(["pessoa", "equipe", "empresa"])
    .safeParse(rascunhoBase?.campos.impacto);
  const urgenciaAnterior = z
    .enum(["parado", "compromisso_hoje", "com_alternativa", "sem_urgencia"])
    .safeParse(rascunhoBase?.campos.urgencia);
  const impacto: Impacto | null =
    extracao?.impacto ?? (impactoAnterior.success ? impactoAnterior.data : null);
  const urgencia: Urgencia | null =
    extracao?.urgencia ?? (urgenciaAnterior.success ? urgenciaAnterior.data : null);
  const classificacao = impacto && urgencia ? classificarPrioridade(impacto, urgencia) : null;
  const camposPropostos =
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
    classificacao?.prioridade ?? (rascunhoBase ? prioridadeDoRascunho(anterior) : null);
  const focoAtual = z
    .string()
    .nullable()
    .parse(conversaResult.rows[0]?.chamado_foco ?? null);
  const numeroContexto =
    turno.entrada.tipo === "selecionar_chamado" ? turno.entrada.numeroChamado : focoAtual;
  const chamadoSelecionado = numeroContexto
    ? (chamados.find((chamado) => chamado.numero === numeroContexto) ?? null)
    : null;
  const respostaArtigo =
    turno.entrada.tipo === "mensagem" ? respostaDeArtigo(artigos, turno.entrada.texto) : null;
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
  const compromissoEm =
    turno.entrada.tipo === "mensagem" ? extrairCompromisso(turno.entrada.texto, agora) : null;
  const prazoPrevistoEm = chamadoSelecionado
    ? avaliarVencimento({ chamado: chamadoSelecionado, agora, calendario: { feriados: [] } })
        .prazoAtualEm
    : null;
  const statusPendentes = await pool.query(
    "SELECT 1 FROM operacoes WHERE conversa_id=$1 AND tipo='sincronizar_status' AND status='pendente' LIMIT 1",
    [conversaId],
  );
  const statusPendente = (statusPendentes.rowCount ?? 0) > 0;
  const canDecide = !(
    (consulta.origem !== "atual" || falha) &&
    (turno.entrada.tipo === "confirmar_rascunho" || proposta?.acao === "confirmar_rascunho")
  );
  const operacaoId = randomUUID();
  const decisao: Omit<Decisao, "resposta"> & { resposta: Resposta } = canDecide
    ? decidir(anterior, turno.entrada, {
        donoId: anterior.funcionarioId,
        agora,
        prioridade,
        candidatos: chamados,
        operacaoId,
        operacaoDoRascunho,
        chamadoSelecionado,
        respostaArtigo,
        statusPendente,
        indicadorSeguranca,
        compromissoEm,
        prazoPrevistoEm,
        consultaAtual: consulta.origem === "atual",
        ...(proposta ? { proposta } : {}),
        ...(camposPropostos ? { camposPropostos } : {}),
      })
    : {
        estado: anterior,
        acao: "rejeitar" as const,
        resposta: falha ?? { codigo: "contexto_indisponivel" },
        regras: [],
        operacao: null,
      };
  if (falha && !interpretacao && turno.entrada.tipo === "mensagem") {
    decisao.acao = "rejeitar";
    decisao.resposta = falha;
    decisao.operacao = null;
    decisao.estado = anterior;
  }
  const correcao = correcaoDaProposta(proposta, decisao);
  const rascunhoDecidido = decisao.estado.rascunho;
  const validacao = rascunhoDecidido
    ? validarRascunho(rascunhoDecidido.campos, prioridadeDoRascunho(decisao.estado))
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
  const client = await pool.connect();
  let operacaoParaEnviar: string | null = null;
  let transferenciaRegistrada: unknown = null;
  try {
    await client.query("BEGIN");
    const atual = await client.query("SELECT versao,estado FROM conversas WHERE id=$1 FOR UPDATE", [
      conversaId,
    ]);
    const versaoAtual = z.number().int().parse(atual.rows[0]?.versao);
    const descartado = versaoAtual !== anterior.versao;
    const estadoFinal = descartado
      ? EstadoConversaSchema.parse(atual.rows[0]?.estado)
      : { ...decisao.estado, versao: Math.max(decisao.estado.versao, anterior.versao + 1) };
    let resposta: Resposta = decisao.resposta;
    let operacaoRegistrada = decisao.operacao;
    let respostaJaPublicada = false;
    if (!descartado) {
      const focoAnterior = z
        .string()
        .nullable()
        .parse(conversaResult.rows[0]?.chamado_foco ?? null);
      const foco =
        turno.entrada.tipo === "selecionar_chamado" &&
        chamadoSelecionado &&
        decisao.acao !== "rejeitar"
          ? chamadoSelecionado.numero
          : focoAnterior;
      const chamadoFoco = chamados.find((item) => item.numero === foco);
      const plano =
        decisao.acao === "transferir"
          ? planejarTransferencia({
              regraIds: decisao.regras,
              prioridade: chamadoFoco?.prioridade ?? prioridade,
              numeroChamado: foco,
            })
          : null;
      const transferencia = plano
        ? {
            nivel: plano.nivel,
            motivo: plano.motivo,
            numeroChamado: foco,
            transferidoEm: agora.toISOString(),
            previsaoEm: chamadoFoco
              ? (preverAtendimento({
                  prioridade: chamadoFoco.prioridade,
                  transferidoEm: agora,
                  calendario: { feriados: [] },
                })?.toISOString() ?? null)
              : null,
          }
        : (conversaResult.rows[0]?.transferencia ?? null);
      transferenciaRegistrada = transferencia;
      await client.query(
        "UPDATE conversas SET versao=$2,estado=$3,chamado_foco=$4,transferencia=$5,atualizada_em=now() WHERE id=$1",
        [conversaId, estadoFinal.versao, estadoFinal, foco, transferencia],
      );
      if (turno.entrada.tipo === "mensagem")
        await evento(
          client,
          conversaId,
          estadoFinal.versao,
          "MensagemRecebida",
          { texto: turno.entrada.texto, clienteId: turno.entrada.clienteId },
          { papel: "funcionario", id: anterior.funcionarioId },
        );
      if (
        turno.entrada.tipo === "mensagem" &&
        /(?:consultar|ver|acompanhar|status|prazo|vencid\w*)\b.{0,60}\bchamados?\b|\bmeus chamados\b/iu.test(
          turno.entrada.texto,
        )
      ) {
        await evento(
          client,
          conversaId,
          estadoFinal.versao,
          "ConsultaSolicitada",
          { origem: "mensagem", clienteId: turno.entrada.clienteId },
          { papel: "funcionario", id: anterior.funcionarioId },
        );
      }
      if (
        turno.entrada.tipo === "resposta_rapida" &&
        decisao.acao !== "rejeitar" &&
        decisao.acao !== "pausado"
      ) {
        const opcao = lerOpcaoDeAfetados(turno.entrada.opcaoId);
        if (opcao)
          await evento(
            client,
            conversaId,
            estadoFinal.versao,
            "RespostaRapidaSelecionada",
            {
              texto: opcao.texto,
              opcaoId: turno.entrada.opcaoId,
              clienteId: turno.entrada.clienteId,
            },
            { papel: "funcionario", id: anterior.funcionarioId },
          );
      }
      if (decisao.operacao) {
        const op = decisao.operacao;
        const inserted = await client.query(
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
        respostaJaPublicada = inserted.rowCount === 0;
        const existing = await client.query(
          "SELECT id,conversa_id,turno_id,tipo,dono_id,payload,status,rascunho_id,revisao,sequencia,recibo FROM operacoes WHERE conversa_id=$1 AND rascunho_id=$2 AND revisao=$3",
          [conversaId, op.rascunhoId, op.revisao],
        );
        const existente = OperacaoRowSchema.parse(existing.rows[0]);
        operacaoRegistrada = OperacaoSchema.parse({
          operacaoId: existente.id,
          conversaId: existente.conversa_id,
          rascunhoId: existente.rascunho_id,
          revisao: existente.revisao,
          sequencia: existente.sequencia,
          tipo: existente.tipo,
          donoId: existente.dono_id,
          payload: existente.payload,
        });
        if (existente.status === "pendente") operacaoParaEnviar = existente.id;
        if (existente.status === "aplicada") {
          const recibo = z.object({ numeroChamado: z.string() }).safeParse(existente.recibo);
          if (recibo.success)
            resposta = {
              codigo: "chamado_ja_confirmado",
              numeroChamado: recibo.data.numeroChamado,
            };
        }
      }
      if (plano?.sincronizarChamado && foco) {
        const statusOp = OperacaoSchema.parse({
          operacaoId,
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
        operacaoRegistrada = statusOp;
        operacaoParaEnviar = statusOp.operacaoId;
      }
    }
    const registro = RegistroDeDecisaoSchema.parse({
      turnoId,
      versaoContrato: "1",
      versaoRegras: VERSAO_REGRAS,
      versaoPrompt: interpretacao ? VERSAO_PROMPT : null,
      modelo: interpretacao?.modelo ?? null,
      estadoAnterior: anterior,
      entradaEfetiva: turno.entrada,
      agora: agora.toISOString(),
      calendario: { fuso: FUSO_ATENDIMENTO, feriados: [] },
      contextoUsado: {
        artigos,
        equipamentos,
        chamados,
        consultaFalhou: consulta.origem === "indisponivel",
        consultaOrigem: consulta.origem,
        consultaEm: consulta.consultadoEm,
        chamadoSelecionado,
        transferencia: transferenciaRegistrada,
        propostaObservada: proposta ?? null,
        evidencias: extracao ?? null,
        operacaoDoRascunho,
        kernel: {
          operacaoId: operacaoRegistrada?.operacaoId ?? operacaoId,
          prioridade,
          camposPropostos: camposPropostos ?? null,
          respostaArtigo,
          statusPendente,
          indicadorSeguranca,
          compromissoEm: compromissoEm?.toISOString() ?? null,
          prazoPrevistoEm: prazoPrevistoEm?.toISOString() ?? null,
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
          ms: artigosMedidos.ms,
        },
        {
          etapa: "equipamentos",
          resumo: `${equipamentos.length} equipamentos do funcionário`,
          ms: msEquipamentos,
        },
        {
          etapa: "chamados",
          resumo:
            consulta.origem === "indisponivel"
              ? "Consulta de chamados indisponível"
              : `${chamados.length} chamados do funcionário (${consulta.origem})`,
          ms: msChamados,
        },
      ],
      descartes: [
        ...descartesDoCodigo,
        ...(proposta?.descartes ?? []).filter(
          (item) => !descartesDoCodigo.some((descarte) => descarte.oQue === item.oQue),
        ),
      ],
      decidiu: descartado ? null : { acao: decisao.acao, regras: decisao.regras },
      correcoes: correcao ? [correcao] : [],
      seguranca,
      contrafactuais,
      custo: {
        tokensEntrada: interpretacao?.tokensEntrada ?? 0,
        tokensSaida: interpretacao?.tokensSaida ?? 0,
        cacheados: 0,
        usd: null,
      },
      latencia: {
        total: Math.round(performance.now() - inicio),
        artigos: artigosMedidos.ms,
        equipamentos: msEquipamentos,
        chamados: msChamados,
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
    await evento(
      client,
      conversaId,
      estadoFinal.versao,
      "DecisaoRegistrada",
      { registro },
      { papel: "sistema" },
    );
    if (!descartado && decisao.acao !== "pausado" && !respostaJaPublicada)
      await evento(
        client,
        conversaId,
        estadoFinal.versao,
        "RespostaPublicada",
        { texto: redigirResposta(resposta) },
        { papel: "assistente" },
      );
    await client.query("UPDATE turnos SET status='concluido' WHERE id=$1", [turnoId]);
    await client.query("COMMIT");
    notificarConversa(conversaId);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  if (operacaoParaEnviar) await recuperarOperacao(operacaoParaEnviar);
}

export async function recuperarOperacao(id: string): Promise<void> {
  const pool = getWebPool();
  const result = await pool.query(
    "SELECT id,conversa_id,turno_id,tipo,dono_id,payload,status,rascunho_id,revisao,sequencia,recibo FROM operacoes WHERE id=$1",
    [id],
  );
  const row = OperacaoRowSchema.parse(result.rows[0]);
  if (row.status !== "pendente") return;
  const operacao = OperacaoSchema.parse({
    operacaoId: row.id,
    conversaId: row.conversa_id,
    rascunhoId: row.rascunho_id,
    revisao: row.revisao,
    sequencia: row.sequencia,
    tipo: row.tipo,
    donoId: row.dono_id,
    payload: row.payload,
  });
  try {
    const recibo = await executarOperacao(operacao);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const changed = await client.query(
        "UPDATE operacoes SET status='aplicada',recibo=$2 WHERE id=$1 AND status='pendente' RETURNING conversa_id",
        [id, recibo],
      );
      if (changed.rowCount) {
        const conversa = await client.query("SELECT versao,estado FROM conversas WHERE id=$1", [
          row.conversa_id,
        ]);
        const versao = z.number().parse(conversa.rows[0]?.versao);
        const estadoAtual = EstadoConversaSchema.parse(conversa.rows[0]?.estado);
        await evento(
          client,
          row.conversa_id,
          versao,
          "ReciboRecebido",
          { recibo },
          { papel: "sistema" },
        );
        if (row.tipo === "sincronizar_status") {
          await evento(
            client,
            row.conversa_id,
            versao,
            "StatusChamadoSincronizado",
            {
              texto:
                recibo.resultado === "superada"
                  ? redigirResposta({ codigo: "status_superado" })
                  : redigirResposta({ codigo: "status_sincronizado" }),
              recibo,
            },
            { papel: "sistema" },
          );
        } else if (estadoAtual.estado === "agent") {
          await evento(
            client,
            row.conversa_id,
            versao,
            "RespostaPublicada",
            {
              texto: redigirResposta({
                codigo: "chamado_confirmado",
                numeroChamado: recibo.numeroChamado,
              }),
            },
            { papel: "assistente" },
          );
        }
      }
      await client.query("COMMIT");
      if (changed.rowCount) {
        await invalidarCacheChamados(row.dono_id);
        notificarConversa(row.conversa_id);
      }
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    if (!(error instanceof ErroDefinitivo)) return;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const changed = await client.query(
        "UPDATE operacoes SET status='recusada' WHERE id=$1 AND status='pendente' RETURNING conversa_id",
        [id],
      );
      if (changed.rowCount) {
        const conversa = await client.query("SELECT versao,estado FROM conversas WHERE id=$1", [
          row.conversa_id,
        ]);
        const versaoAtual = z.number().parse(conversa.rows[0]?.versao);
        const estadoAtual = EstadoConversaSchema.parse(conversa.rows[0]?.estado);
        await evento(
          client,
          row.conversa_id,
          versaoAtual,
          "OperacaoRecusada",
          { operacaoId: id, motivo: error.message },
          { papel: "sistema" },
        );
        if (row.tipo !== "sincronizar_status" && estadoAtual.estado === "agent")
          await evento(
            client,
            row.conversa_id,
            versaoAtual,
            "RespostaPublicada",
            {
              texto: redigirResposta({ codigo: "envio_recusado" }),
            },
            { papel: "assistente" },
          );
      }
      await client.query("COMMIT");
      if (changed.rowCount) notificarConversa(row.conversa_id);
    } catch (failure) {
      await client.query("ROLLBACK");
      throw failure;
    } finally {
      client.release();
    }
  }
}

async function recuperarStatusDaConversa(conversaId: string): Promise<void> {
  const result = await getWebPool().query(
    "SELECT id FROM operacoes WHERE conversa_id=$1 AND tipo='sincronizar_status' AND status='pendente' ORDER BY sequencia,id",
    [conversaId],
  );
  for (const row of result.rows)
    await recuperarOperacao(z.object({ id: z.string().uuid() }).parse(row).id);
}

/** Todas as entregas de status desta conversa compartilham o lock do turno. */
export async function recuperarSincronizacoesPendentes(conversaId?: string): Promise<void> {
  const ids = conversaId
    ? [conversaId]
    : (
        await getWebPool().query(
          "SELECT DISTINCT conversa_id FROM operacoes WHERE tipo='sincronizar_status' AND status='pendente' ORDER BY conversa_id LIMIT 4",
        )
      ).rows.map((row: unknown) => z.object({ conversa_id: z.string() }).parse(row).conversa_id);
  await Promise.allSettled(
    ids.map(async (id) => {
      const lock = await getLockPool().connect();
      try {
        await lock.query("SELECT pg_advisory_lock(hashtextextended($1, 0))", [id]);
        await recuperarStatusDaConversa(id);
      } finally {
        await lock.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [id]);
        lock.release();
      }
    }),
  );
}

export async function processarConversa(conversaId: string): Promise<void> {
  const lock = await getLockPool().connect();
  try {
    await lock.query("SELECT pg_advisory_lock(hashtextextended($1, 0))", [conversaId]);
    await recuperarStatusDaConversa(conversaId);
    const pendentes = await getWebPool().query(
      "SELECT id FROM turnos WHERE conversa_id=$1 AND status='pendente' ORDER BY criado_em,id",
      [conversaId],
    );
    for (const row of pendentes.rows) await processarUm(conversaId, z.string().parse(row.id));
    const operacoes = await getWebPool().query(
      "SELECT id FROM operacoes WHERE conversa_id=$1 AND status='pendente' ORDER BY id",
      [conversaId],
    );
    for (const row of operacoes.rows) await recuperarOperacao(z.string().parse(row.id));
  } finally {
    await lock.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [conversaId]);
    lock.release();
  }
}
