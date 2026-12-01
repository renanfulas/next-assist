import {
  EstadoConversaSchema,
  PrioridadeSchema,
  ReciboSchema,
  RegistroDeDecisaoSchema,
  type EstadoConversa,
} from "@nexo/shared";
import { z } from "zod";
import type {
  ChatSnapshot,
  DraftView,
  ChatMessage,
  DecisionView,
  TicketSummaryView,
  TicketDetailView,
} from "../../components/chat-types";
import { calcularPrazo, FUSO_ATENDIMENTO } from "../domain/calendario";
import { validarRascunho } from "../domain/rascunho";
import { descreverRegra, POLITICA, REGRAS, type RegraId } from "../domain/regras";
import { getWebPool } from "../infra/db";
import type { UsuarioSessao } from "../infra/sessoes";
import { opcoesDeAfetados } from "../kernel/opcoes-rapidas";
import { consultarChamados } from "../infra/cache-chamados";
import { avaliarVencimento } from "../domain/vencimento";

const EventoRowSchema = z.object({
  id: z.coerce.number().int(),
  versao: z.number().int(),
  tipo: z.string(),
  dados: z.unknown(),
});
const OperacaoRowSchema = z.object({
  tipo: z.enum(["criar_chamado", "atualizar_chamado", "reabrir_chamado"]),
  status: z.string(),
  recibo: z.unknown().nullable(),
});
const EvidenciasSchema = z.object({
  verificados: z.array(z.object({ campo: z.string(), mensagemId: z.string(), trecho: z.string() })),
  rejeitados: z.array(z.object({ campo: z.string(), motivo: z.string() })),
});
const ProgressoSchema = z.object({ turnoId: z.string(), etapa: z.string(), resumo: z.string() });
const MetaConversaSchema = z.object({
  chamado_foco: z.string().nullable(),
  transferencia: z
    .object({
      nivel: z.enum(["N1", "N2"]),
      motivo: z.string(),
      numeroChamado: z.string().nullable(),
      transferidoEm: z.string().datetime(),
      previsaoEm: z.string().datetime().nullable(),
    })
    .nullable(),
});

function dataLocal(valor: string): string {
  return new Date(valor).toLocaleString("pt-BR", {
    timeZone: FUSO_ATENDIMENTO,
    dateStyle: "short",
    timeStyle: "short",
  });
}

function resumoChamado(
  chamado: { numero: string; titulo: string; status: string; abertoEm: string },
  vencido: boolean,
): TicketSummaryView {
  const status =
    chamado.status === "resolvido"
      ? "Resolvido"
      : vencido
        ? "Vencido"
        : chamado.status === "em_andamento"
          ? "Em andamento"
          : chamado.status === "aguardando_analista"
            ? "Aguardando analista"
            : "Aberto";
  const statusCor: TicketSummaryView["statusCor"] =
    chamado.status === "resolvido"
      ? "verde"
      : vencido
        ? "amarelo"
        : chamado.status === "em_andamento"
          ? "azul"
          : "cinza";
  return {
    numero: chamado.numero,
    titulo: chamado.titulo,
    status,
    statusCor,
    dataResumo: dataLocal(chamado.abertoEm),
  };
}

export async function estadoDoDono(usuario: UsuarioSessao): Promise<EstadoConversa | null> {
  const result = await getWebPool().query("SELECT estado FROM conversas WHERE funcionario_id=$1", [
    usuario.id,
  ]);
  const parsed = EstadoConversaSchema.safeParse(result.rows[0]?.estado);
  return parsed.success ? parsed.data : null;
}

export async function snapshotDoDono(
  usuario: UsuarioSessao,
  sessaoId?: string,
): Promise<ChatSnapshot & { proximoCursor: number }> {
  const estado = await estadoDoDono(usuario);
  if (!estado) throw new Error("Conversa não encontrada.");
  const [events, operations, session, pending, metaResult, consulta] = await Promise.all([
    getWebPool().query(
      "SELECT id,versao,tipo,dados FROM eventos WHERE conversa_id=$1 ORDER BY id DESC LIMIT 500",
      [estado.conversaId],
    ),
    estado.rascunho
      ? getWebPool().query(
          "SELECT tipo,status,recibo FROM operacoes WHERE conversa_id=$1 AND rascunho_id=$2 AND revisao=$3 LIMIT 1",
          [estado.conversaId, estado.rascunho.id, estado.rascunho.revisao],
        )
      : Promise.resolve({ rows: [] as unknown[] }),
    sessaoId
      ? getWebPool().query(
          "SELECT mensagens FROM sessoes WHERE id=$1 AND usuario_id=$2 AND expira_em>now()",
          [sessaoId, usuario.id],
        )
      : getWebPool().query(
          "SELECT mensagens FROM sessoes WHERE usuario_id=$1 AND expira_em>now() ORDER BY criada_em DESC LIMIT 1",
          [usuario.id],
        ),
    getWebPool().query(
      "SELECT id FROM turnos WHERE conversa_id=$1 AND status='pendente' ORDER BY criado_em,id LIMIT 1",
      [estado.conversaId],
    ),
    getWebPool().query(
      "SELECT chamado_foco,transferencia FROM conversas WHERE id=$1 AND funcionario_id=$2",
      [estado.conversaId, usuario.id],
    ),
    consultarChamados(usuario.id),
  ]);
  const meta = MetaConversaSchema.parse(metaResult.rows[0]);
  const agora = new Date();
  const itens = consulta.chamados.map((chamado) => ({
    chamado,
    vencimento: avaliarVencimento({ chamado, agora, calendario: { feriados: [] } }),
  }));
  const lista: TicketSummaryView[] = itens.map(({ chamado, vencimento }) =>
    resumoChamado(chamado, vencimento.vencido),
  );
  const selecionado = itens.find(({ chamado }) => chamado.numero === meta.chamado_foco);
  const transferencia = meta.transferencia
    ? {
        nivel: meta.transferencia.nivel,
        motivo: meta.transferencia.motivo,
        previsaoEm: meta.transferencia.previsaoEm,
      }
    : null;
  const resumoSelecionado = selecionado
    ? resumoChamado(selecionado.chamado, selecionado.vencimento.vencido)
    : null;
  const chamadoSelecionado: TicketDetailView | null =
    selecionado && resumoSelecionado
      ? {
          numero: selecionado.chamado.numero,
          titulo: selecionado.chamado.titulo,
          status: resumoSelecionado.status,
          statusCor: resumoSelecionado.statusCor,
          descricao: selecionado.chamado.descricao,
          categoria: selecionado.chamado.categoria,
          prioridade: selecionado.chamado.prioridade,
          abertoEm: selecionado.chamado.abertoEm,
          ultimaAtualizacaoEm: selecionado.chamado.atualizadoEm,
          prazoOriginalEm: selecionado.vencimento.prazoOriginalEm?.toISOString() ?? null,
          prazoOriginalTexto: selecionado.vencimento.prazoOriginalEm
            ? dataLocal(selecionado.vencimento.prazoOriginalEm.toISOString())
            : "Sem prazo definido",
          vencido: selecionado.vencimento.vencido,
          explicacaoAtraso: selecionado.vencimento.vencido
            ? selecionado.vencimento.explicacao
            : null,
          previsaoAtendimentoEm:
            meta.transferencia?.numeroChamado === selecionado.chamado.numero
              ? meta.transferencia.previsaoEm
              : null,
          encaminhadoN2:
            meta.transferencia?.nivel === "N2" &&
            meta.transferencia.numeroChamado === selecionado.chamado.numero,
        }
      : null;
  const eventRows = events.rows.map((row: unknown) => EventoRowSchema.parse(row)).reverse();
  const consultaVisivel = Boolean(
    meta.chamado_foco || eventRows.some((row) => row.tipo === "ConsultaSolicitada"),
  );
  const decisoes = new Map<number, DecisionView>();
  const perguntas = new Map<number, NonNullable<ChatMessage["respostasRapidas"]>>();
  for (const row of eventRows) {
    if (row.tipo !== "DecisaoRegistrada") continue;
    const dados = z.object({ registro: RegistroDeDecisaoSchema }).safeParse(row.dados);
    if (!dados.success) continue;
    const registro = dados.data.registro;
    if (registro.desfecho === "descartado") continue;
    const extracao = EvidenciasSchema.safeParse(registro.contextoUsado.evidencias);
    const estadoResultante = EstadoConversaSchema.safeParse(
      z.object({ estadoResultante: z.unknown() }).safeParse(registro.contextoUsado.kernel).data
        ?.estadoResultante,
    );
    if (
      registro.decidiu?.acao === "rascunho" &&
      estadoResultante.success &&
      estadoResultante.data.rascunho &&
      !z
        .enum(["pessoa", "equipe", "empresa"])
        .safeParse(estadoResultante.data.rascunho.campos.afetados).success
    ) {
      perguntas.set(row.versao, opcoesDeAfetados(estadoResultante.data.rascunho));
    }
    const aceitas = extracao.success ? extracao.data.verificados : [];
    decisoes.set(row.versao, {
      turnoId: registro.turnoId,
      resumo: registro.entendeu?.resumo ?? null,
      consultou: registro.consultou.map((item) => item.resumo),
      descartes: registro.descartes,
      proposta:
        z.object({ acao: z.string() }).safeParse(registro.contextoUsado.propostaObservada).data
          ?.acao ?? null,
      autorizacao: registro.decidiu?.acao ?? null,
      regras: (registro.decidiu?.regras ?? []).map((id) =>
        Object.hasOwn(REGRAS, id)
          ? descreverRegra(id as RegraId)
          : { id, nome: id, texto: "Regra desta versão indisponível." },
      ),
      correcoes: registro.correcoes,
      confianca: registro.seguranca?.valor ?? null,
      operacoes: registro.operacoes.map((op) => ({ tipo: op.tipo, id: op.operacaoId })),
      recibos: registro.recibos.map((recibo) => ({
        numeroChamado: recibo.numeroChamado,
        resultado: recibo.resultado,
      })),
      versoes: {
        contrato: registro.versaoContrato,
        regras: registro.versaoRegras,
        prompt: registro.versaoPrompt,
        modelo: registro.modelo,
      },
      seguranca: registro.seguranca,
      contrafactuais: registro.contrafactuais,
      evidencias: (registro.entendeu?.dados ?? []).flatMap((dado) =>
        dado.evidencia
          ? [
              {
                mensagemId: dado.evidencia.mensagemId,
                campo: dado.campo,
                trecho: dado.evidencia.trecho,
                verificada: aceitas.some(
                  (item) =>
                    item.mensagemId === dado.evidencia?.mensagemId &&
                    item.campo === dado.campo &&
                    item.trecho === dado.evidencia.trecho,
                ),
              },
            ]
          : [],
      ),
    });
  }
  for (const row of eventRows) {
    if (row.tipo !== "ReciboRecebido") continue;
    const dados = z.object({ recibo: ReciboSchema }).safeParse(row.dados);
    if (!dados.success) continue;
    const decisao = [...decisoes.values()].find((item) =>
      item.operacoes.some((op) => op.id === dados.data.recibo.operacaoId),
    );
    if (decisao)
      decisao.recibos.push({
        numeroChamado: dados.data.recibo.numeroChamado,
        resultado: dados.data.recibo.resultado,
      });
  }
  const usadasDecisoes = new Set<number>();
  const escolhas = eventRows.flatMap((row) =>
    row.tipo === "RespostaRapidaSelecionada"
      ? (z.object({ opcaoId: z.string() }).safeParse(row.dados).data?.opcaoId ?? [])
      : [],
  );
  const mensagens: ChatMessage[] = eventRows.flatMap((row) => {
    const dados = z
      .object({ texto: z.string(), clienteId: z.string().optional() })
      .safeParse(row.dados);
    if (
      !dados.success ||
      ![
        "MensagemRecebida",
        "RespostaPublicada",
        "RespostaRapidaSelecionada",
        "MensagemAnalista",
        "AtendimentoAssumido",
        "AtendimentoDevolvido",
        "AtendimentoEncerrado",
        "StatusChamadoSincronizado",
      ].includes(row.tipo)
    )
      return [];
    const decisao =
      row.tipo === "RespostaPublicada" && !usadasDecisoes.has(row.versao)
        ? decisoes.get(row.versao)
        : undefined;
    if (decisao) usadasDecisoes.add(row.versao);
    const opcoes = row.tipo === "RespostaPublicada" ? perguntas.get(row.versao) : undefined;
    const selecionada = opcoes?.find((opcao) => escolhas.includes(opcao.id))?.id;
    const vigentes = opcoes?.some((opcao) =>
      opcao.id.startsWith(`afetados:${estado.rascunho?.id}:${estado.rascunho?.revisao}:`),
    );
    const autor =
      row.tipo === "RespostaPublicada"
        ? ("assistente" as const)
        : row.tipo === "MensagemRecebida" || row.tipo === "RespostaRapidaSelecionada"
          ? ("funcionario" as const)
          : row.tipo === "MensagemAnalista"
            ? ("analista" as const)
            : ("sistema" as const);
    return [
      {
        id: String(row.id),
        autor,
        texto: dados.data.texto,
        ...(row.tipo === "MensagemRecebida" && dados.data.clienteId
          ? { clienteId: dados.data.clienteId }
          : {}),
        ...(decisao ? { decisao, progresso: decisao.consultou } : {}),
        ...(opcoes
          ? {
              pergunta: "Quem está sendo afetado?",
              ...(vigentes || selecionada ? { respostasRapidas: opcoes } : {}),
              ...(selecionada ? { respostaSelecionada: selecionada } : {}),
            }
          : {}),
      },
    ];
  });
  const pendingId = z.object({ id: z.string() }).safeParse(pending.rows[0]).data?.id;
  const progressoPorEtapa = new Map<string, string>();
  if (pendingId)
    for (const row of eventRows) {
      if (row.tipo !== "ProgressoRegistrado") continue;
      const dados = ProgressoSchema.safeParse(row.dados);
      if (dados.success && dados.data.turnoId === pendingId)
        progressoPorEtapa.set(dados.data.etapa, dados.data.resumo);
    }
  let rascunho: DraftView | null = null;
  if (estado.rascunho) {
    const campos = z
      .object({
        titulo: z.string().optional(),
        descricao: z.string().optional(),
        categoria: z.string().optional(),
        afetados: z.string().optional(),
        prioridade: PrioridadeSchema.nullable().optional(),
        criadoEm: z.string().datetime().optional(),
        acaoAlvo: z.enum(["criar_chamado", "atualizar_chamado", "reabrir_chamado"]).optional(),
        numeroChamadoAlvo: z.string().optional(),
      })
      .parse(estado.rascunho.campos);
    const operacao = OperacaoRowSchema.safeParse(operations.rows[0]);
    const recibo = z
      .object({ numeroChamado: z.string().nullable() })
      .safeParse(operacao.success ? operacao.data.recibo : null);
    const estadoEnvio: DraftView["estado"] =
      recibo.success && recibo.data.numeroChamado
        ? "enviado"
        : operacao.success
          ? operacao.data.status === "recusada"
            ? "erro"
            : "verificando"
          : "aguardando_confirmacao";
    const inicio = campos.criadoEm ? new Date(campos.criadoEm) : new Date();
    const prazo = campos.prioridade
      ? calcularPrazo(campos.prioridade, inicio, { feriados: [] }).venceEm
      : null;
    const confirmavel = validarRascunho(estado.rascunho.campos, campos.prioridade ?? null).pronto;
    const tipoOperacao = operacao.success ? operacao.data.tipo : campos.acaoAlvo;
    const tipo: DraftView["tipo"] =
      tipoOperacao === "reabrir_chamado"
        ? "Reabertura"
        : tipoOperacao === "atualizar_chamado"
          ? "Atualização"
          : "Novo chamado";
    rascunho = {
      id: estado.rascunho.id,
      revisao: estado.rascunho.revisao,
      tipo,
      titulo: campos.titulo ?? "Rascunho incompleto",
      descricao: campos.descricao ?? "",
      categoria: campos.categoria ?? "A esclarecer",
      prioridade: campos.prioridade ?? "A esclarecer",
      afetados: campos.afetados ?? "A esclarecer",
      prazoResposta: prazo
        ? prazo.toLocaleString("pt-BR", { timeZone: FUSO_ATENDIMENTO })
        : "A calcular",
      estado: estadoEnvio,
      confirmavel,
      ...(recibo.success && recibo.data.numeroChamado
        ? { numeroChamado: recibo.data.numeroChamado }
        : campos.numeroChamadoAlvo
          ? { numeroChamado: campos.numeroChamadoAlvo }
          : {}),
    };
  }
  const cursor = eventRows.at(-1)?.id ?? 0;
  const usadas = z.object({ mensagens: z.number().int() }).safeParse(session.rows[0]);
  return {
    conversaId: estado.conversaId,
    funcionario: {
      nome: usuario.nome,
      email: usuario.email,
      iniciais: usuario.nome
        .split(" ")
        .map((parte) => parte[0])
        .slice(0, 2)
        .join("")
        .toUpperCase(),
    },
    mensagens,
    rascunho,
    contagem: {
      usadas: usadas.success ? usadas.data.mensagens : 0,
      limite: POLITICA.limiteMensagensSessao,
    },
    assistenteOnline: estado.estado === "agent",
    progressoAtual: [...progressoPorEtapa.values()],
    proximoCursor: cursor,
    ...(consultaVisivel
      ? {
          consulta: {
            estado: consulta.origem === "indisponivel" ? ("erro" as const) : ("pronto" as const),
            chamados: lista,
            atualizadoEm: consulta.consultadoEm,
            origem: consulta.origem === "indisponivel" ? null : consulta.origem,
            ...(consulta.origem === "cache"
              ? { mensagem: "Dados anteriores; o serviço de chamados está indisponível." }
              : {}),
          },
        }
      : {}),
    chamadoSelecionado,
    transferencia,
  };
}
