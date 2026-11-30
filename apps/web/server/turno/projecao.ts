import { EstadoConversaSchema, PrioridadeSchema, type EstadoConversa } from "@nexo/shared";
import { z } from "zod";
import type { ChatSnapshot, DraftView, ChatMessage } from "../../components/chat-types";
import { calcularPrazo } from "../domain/calendario";
import { getWebPool } from "../infra/db";
import type { UsuarioSessao } from "../infra/sessoes";

const EventoRowSchema = z.object({ id: z.coerce.number().int(), tipo: z.string(), dados: z.unknown() });
const OperacaoRowSchema = z.object({ status: z.string(), recibo: z.unknown().nullable() });

export async function estadoDoDono(usuario: UsuarioSessao): Promise<EstadoConversa | null> {
  const result = await getWebPool().query("SELECT estado FROM conversas WHERE funcionario_id=$1", [usuario.id]);
  const parsed = EstadoConversaSchema.safeParse(result.rows[0]?.estado);
  return parsed.success ? parsed.data : null;
}

export async function snapshotDoDono(usuario: UsuarioSessao): Promise<ChatSnapshot & { proximoCursor: number }> {
  const estado = await estadoDoDono(usuario);
  if (!estado) throw new Error("Conversa não encontrada.");
  const [events, operations, session] = await Promise.all([
    getWebPool().query("SELECT id,tipo,dados FROM eventos WHERE conversa_id=$1 ORDER BY id DESC LIMIT 100", [estado.conversaId]),
    estado.rascunho ? getWebPool().query("SELECT status,recibo FROM operacoes WHERE conversa_id=$1 AND rascunho_id=$2 AND revisao=$3 LIMIT 1", [estado.conversaId, estado.rascunho.id, estado.rascunho.revisao]) : Promise.resolve({ rows: [] as unknown[] }),
    getWebPool().query("SELECT mensagens FROM sessoes WHERE usuario_id=$1 AND expira_em>now() ORDER BY criada_em DESC LIMIT 1", [usuario.id]),
  ]);
  const eventRows = events.rows.map((row: unknown) => EventoRowSchema.parse(row)).reverse();
  const mensagens: ChatMessage[] = eventRows.flatMap((row) => {
    const dados = z.object({ texto: z.string() }).safeParse(row.dados);
    if (!dados.success || (row.tipo !== "MensagemRecebida" && row.tipo !== "RespostaPublicada")) return [];
    return [{ id: String(row.id), autor: row.tipo === "MensagemRecebida" ? "funcionario" as const : "assistente" as const, texto: dados.data.texto }];
  });
  let rascunho: DraftView | null = null;
  if (estado.rascunho) {
    const campos = z.object({ titulo: z.string().optional(), descricao: z.string().optional(), categoria: z.string().optional(), afetados: z.string().optional(), prioridade: PrioridadeSchema.nullable().optional(), criadoEm: z.string().datetime().optional() }).parse(estado.rascunho.campos);
    const operacao = OperacaoRowSchema.safeParse(operations.rows[0]);
    const recibo = z.object({ numeroChamado: z.string().nullable() }).safeParse(operacao.success ? operacao.data.recibo : null);
    const estadoEnvio: DraftView["estado"] = recibo.success && recibo.data.numeroChamado ? "enviado" : operacao.success ? operacao.data.status === "recusada" ? "erro" : "verificando" : "aguardando_confirmacao";
    const inicio = campos.criadoEm ? new Date(campos.criadoEm) : new Date();
    const prazo = campos.prioridade ? calcularPrazo(campos.prioridade, inicio, { feriados: [] }).venceEm : null;
    rascunho = { id: estado.rascunho.id, revisao: estado.rascunho.revisao, tipo: "Novo chamado", titulo: campos.titulo ?? "Rascunho incompleto", descricao: campos.descricao ?? "", categoria: campos.categoria ?? "A esclarecer", prioridade: campos.prioridade ?? "A esclarecer", afetados: campos.afetados ?? "A esclarecer", prazoResposta: prazo ? prazo.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "A calcular", estado: estadoEnvio, ...(recibo.success && recibo.data.numeroChamado ? { numeroChamado: recibo.data.numeroChamado } : {}) };
  }
  const cursor = eventRows.at(-1)?.id ?? 0;
  const usadas = z.object({ mensagens: z.number().int() }).safeParse(session.rows[0]);
  return { conversaId: estado.conversaId, funcionario: { nome: usuario.nome, email: usuario.email, iniciais: usuario.nome.split(" ").map((parte) => parte[0]).slice(0, 2).join("").toUpperCase() }, mensagens, rascunho, contagem: { usadas: usadas.success ? usadas.data.mensagens : 0, limite: 30 }, assistenteOnline: estado.estado === "agent", proximoCursor: cursor };
}
