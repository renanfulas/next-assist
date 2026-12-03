import { EstadoConversaSchema, RegistroDeDecisaoSchema } from "@nexo/shared";
import { z } from "zod";
import type { DecisionView } from "../../components/chat-types";
import { descreverRegra, REGRAS, type RegraId } from "../domain/regras";
import { getWebPool } from "../infra/db";
import { consultarChamados } from "../infra/cache-chamados";
import type { UsuarioSessao } from "../infra/sessoes";

const TransferenciaSchema = z.object({
  nivel: z.enum(["N1", "N2"]),
  motivo: z.string(),
  previsaoEm: z.string().datetime().nullable(),
});
const LinhaSchema = z.object({
  id: z.string(),
  versao: z.number().int(),
  estado: EstadoConversaSchema,
  chamado_foco: z.string().nullable(),
  transferencia: TransferenciaSchema.nullable(),
  atualizada_em: z.date(),
  funcionario_id: z.string(),
  nome: z.string(),
  area: z.string(),
});
const EventoSchema = z.object({
  id: z.coerce.number().int(),
  conversa_id: z.string(),
  versao: z.number().int(),
  tipo: z.string(),
  dados: z.unknown(),
  criado_em: z.date(),
});
type Linha = z.infer<typeof LinhaSchema>;

function iniciais(nome: string): string {
  return nome
    .split(" ")
    .map((parte) => parte[0] ?? "")
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function decisaoResumida(registro: z.infer<typeof RegistroDeDecisaoSchema>): DecisionView {
  return {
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
  };
}

function ultimaMensagem(eventos: z.infer<typeof EventoSchema>[]): string | null {
  for (const evento of [...eventos].reverse()) {
    if (!["MensagemRecebida", "RespostaPublicada", "MensagemAnalista"].includes(evento.tipo))
      continue;
    const dados = z.object({ texto: z.string() }).safeParse(evento.dados);
    if (dados.success) return dados.data.texto;
  }
  return null;
}

function naoLidas(eventos: z.infer<typeof EventoSchema>[]): number {
  const ultimaResposta = Math.max(
    0,
    ...eventos
      .filter((evento) => evento.tipo === "RespostaPublicada" || evento.tipo === "MensagemAnalista")
      .map((evento) => evento.id),
  );
  return eventos.filter(
    (evento) => evento.tipo === "MensagemRecebida" && evento.id > ultimaResposta,
  ).length;
}

async function buscarLinhas(): Promise<Linha[]> {
  const result = await getWebPool().query(`
    SELECT c.id,c.versao,c.estado,c.chamado_foco,c.transferencia,c.atualizada_em,
           u.id AS funcionario_id,u.nome,u.area
    FROM conversas c JOIN usuarios u ON u.id=c.funcionario_id
    ORDER BY c.atualizada_em DESC,c.id
  `);
  return result.rows.map((row: unknown) => LinhaSchema.parse(row));
}

async function buscarEventos(
  conversaIds: string[],
): Promise<Map<string, z.infer<typeof EventoSchema>[]>> {
  const result = conversaIds.length
    ? await getWebPool().query(
        "SELECT id,conversa_id,versao,tipo,dados,criado_em FROM eventos WHERE conversa_id=ANY($1::text[]) ORDER BY id",
        [conversaIds],
      )
    : { rows: [] as unknown[] };
  const mapa = new Map<string, z.infer<typeof EventoSchema>[]>();
  for (const row of result.rows) {
    const evento = EventoSchema.parse(row);
    const grupo = mapa.get(evento.conversa_id) ?? [];
    grupo.push(evento);
    mapa.set(evento.conversa_id, grupo);
  }
  return mapa;
}

export type FiltroConsole = "todas" | "fila" | "minhas" | "agent";

export async function listarConversasConsole(
  analista: UsuarioSessao,
  filtro: FiltroConsole,
  busca: string,
) {
  const linhas = await buscarLinhas();
  const eventos = await buscarEventos(linhas.map((linha) => linha.id));
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const conversas = linhas.flatMap((linha) => {
    const estado = linha.estado;
    if (filtro === "fila" && estado.estado !== "aguardando_analista") return [];
    if (filtro === "minhas" && estado.analistaResponsavel !== analista.id) return [];
    if (filtro === "agent" && estado.estado !== "agent") return [];
    const eventosDaConversa = eventos.get(linha.id) ?? [];
    const resumo = ultimaMensagem(eventosDaConversa);
    if (
      termo &&
      ![linha.nome, linha.area, linha.chamado_foco ?? "", resumo ?? ""].some((valor) =>
        valor.toLocaleLowerCase("pt-BR").includes(termo),
      )
    )
      return [];
    return [
      {
        id: linha.id,
        versao: linha.versao,
        estado: estado.estado,
        funcionario: { nome: linha.nome, area: linha.area, iniciais: iniciais(linha.nome) },
        analistaResponsavel: estado.analistaResponsavel,
        nivel: linha.transferencia?.nivel ?? null,
        motivo: linha.transferencia?.motivo ?? null,
        numeroChamado: linha.chamado_foco,
        ultimaMensagem: resumo,
        atualizadaEm: linha.atualizada_em.toISOString(),
        naoLidas: naoLidas(eventosDaConversa),
      },
    ];
  });
  return { conversas };
}

export async function detalheConversaConsole(conversaId: string) {
  const result = await getWebPool().query(
    `
    SELECT c.id,c.versao,c.estado,c.chamado_foco,c.transferencia,c.atualizada_em,
           u.id AS funcionario_id,u.nome,u.area
    FROM conversas c JOIN usuarios u ON u.id=c.funcionario_id WHERE c.id=$1
  `,
    [conversaId],
  );
  const linha = LinhaSchema.safeParse(result.rows[0]);
  if (!linha.success) return null;
  const [eventos, consulta] = await Promise.all([
    buscarEventos([conversaId]),
    consultarChamados(linha.data.funcionario_id),
  ]);
  const historico = eventos.get(conversaId) ?? [];
  const decisoes = new Map<number, DecisionView>();
  for (const evento of historico) {
    if (evento.tipo !== "DecisaoRegistrada") continue;
    const parsed = z.object({ registro: RegistroDeDecisaoSchema }).safeParse(evento.dados);
    if (parsed.success && parsed.data.registro.desfecho !== "descartado")
      decisoes.set(evento.versao, decisaoResumida(parsed.data.registro));
  }
  const usadas = new Set<number>();
  const mensagens = historico.flatMap((evento) => {
    const tipo = evento.tipo;
    if (
      ![
        "MensagemRecebida",
        "RespostaPublicada",
        "MensagemAnalista",
        "AtendimentoAssumido",
        "AtendimentoDevolvido",
        "AtendimentoEncerrado",
      ].includes(tipo)
    )
      return [];
    const dados = z.object({ texto: z.string() }).safeParse(evento.dados);
    const texto = dados.success
      ? dados.data.texto
      : tipo === "AtendimentoAssumido"
        ? "Analista assumiu o atendimento."
        : tipo === "AtendimentoDevolvido"
          ? "Atendimento devolvido ao assistente."
          : tipo === "AtendimentoEncerrado"
            ? "Atendimento encerrado."
            : null;
    if (!texto) return [];
    const decisao =
      tipo === "RespostaPublicada" && !usadas.has(evento.versao)
        ? decisoes.get(evento.versao)
        : undefined;
    if (decisao) usadas.add(evento.versao);
    const autor =
      tipo === "MensagemRecebida"
        ? ("funcionario" as const)
        : tipo === "RespostaPublicada"
          ? ("assistente" as const)
          : tipo === "MensagemAnalista"
            ? ("analista" as const)
            : ("sistema" as const);
    return [
      {
        id: String(evento.id),
        autor,
        texto,
        criadoEm: evento.criado_em.toISOString(),
        ...(decisao ? { decisao } : {}),
      },
    ];
  });
  return {
    conversa: {
      id: linha.data.id,
      versao: linha.data.versao,
      estado: linha.data.estado.estado,
      funcionario: {
        nome: linha.data.nome,
        area: linha.data.area,
        iniciais: iniciais(linha.data.nome),
      },
      analistaResponsavel: linha.data.estado.analistaResponsavel,
      transferencia: linha.data.transferencia
        ? {
            nivel: linha.data.transferencia.nivel,
            motivo: linha.data.transferencia.motivo,
            previsaoEm: linha.data.transferencia.previsaoEm,
          }
        : null,
      chamadoFoco: linha.data.chamado_foco,
      mensagens,
      chamados: consulta.chamados.map((chamado) => ({
        numero: chamado.numero,
        titulo: chamado.titulo,
        status: chamado.status,
        prioridade: chamado.prioridade,
        categoria: chamado.categoria,
      })),
    },
  };
}
