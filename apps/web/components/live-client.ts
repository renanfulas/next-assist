import { ApiErroSchema, EntradaSchema, type Entrada } from "@nexo/shared";
import { z } from "zod";
import type { ChatSnapshot } from "@/components/chat-types";

const UsuarioSchema = z.object({
  id: z.string().min(1),
  nome: z.string().min(1),
  email: z.email(),
  area: z.string(),
  papel: z.enum(["funcionario", "analista"]),
  nivel: z.enum(["N1", "N2"]).nullable(),
});

const MensagemSchema = z.object({
  id: z.string().min(1),
  autor: z.enum(["funcionario", "assistente", "analista", "sistema"]),
  texto: z.string(),
  clienteId: z.string().optional(),
  progresso: z.array(z.string()).optional(),
  pergunta: z.string().optional(),
  respostasRapidas: z.array(z.object({ id: z.string(), texto: z.string() })).optional(),
  respostaSelecionada: z.string().optional(),
  decisao: z
    .object({
      turnoId: z.string(),
      resumo: z.string().nullable(),
      consultou: z.array(z.string()),
      descartes: z.array(z.object({ oQue: z.string(), motivo: z.string() })),
      proposta: z.string().nullable(),
      autorizacao: z.string().nullable(),
      regras: z.array(z.object({ id: z.string(), nome: z.string(), texto: z.string() })),
      correcoes: z.array(
        z.object({ proposto: z.string(), aplicado: z.string(), regra: z.string() }),
      ),
      confianca: z.number().nullable(),
      operacoes: z.array(z.object({ tipo: z.string(), id: z.string() })),
      recibos: z.array(z.object({ numeroChamado: z.string().nullable(), resultado: z.string() })),
      versoes: z.object({
        contrato: z.string(),
        regras: z.string(),
        prompt: z.string().nullable(),
        modelo: z.string().nullable(),
      }),
      seguranca: z
        .object({
          valor: z.number().min(0).max(1),
          componentes: z.array(z.object({ rotulo: z.string(), delta: z.number() })),
        })
        .nullable()
        .optional(),
      contrafactuais: z.array(z.object({ se: z.string(), entao: z.string() })).optional(),
      evidencias: z
        .array(
          z.object({
            mensagemId: z.string(),
            campo: z.string(),
            trecho: z.string(),
            verificada: z.boolean(),
          }),
        )
        .optional(),
    })
    .optional(),
});

const RascunhoSchema = z.object({
  id: z.string().min(1),
  revisao: z.number().int().positive(),
  tipo: z.enum(["Novo chamado", "Atualização", "Reabertura"]),
  titulo: z.string(),
  descricao: z.string(),
  categoria: z.string(),
  prioridade: z.string(),
  prazoResposta: z.string(),
  afetados: z.string(),
  confirmavel: z.boolean(),
  estado: z.enum(["aguardando_confirmacao", "verificando", "enviado", "erro"]),
  numeroChamado: z.string().optional(),
  erro: z.string().optional(),
});

const StatusCorSchema = z.enum(["azul", "amarelo", "verde", "cinza"]);

const ChamadoResumoSchema = z.object({
  numero: z.string().min(1),
  titulo: z.string(),
  status: z.string(),
  statusCor: StatusCorSchema,
  dataResumo: z.string(),
});

const ChamadoDetalheSchema = ChamadoResumoSchema.omit({ dataResumo: true }).extend({
  descricao: z.string(),
  categoria: z.string(),
  prioridade: z.string(),
  abertoEm: z.string(),
  ultimaAtualizacaoEm: z.string(),
  prazoOriginalEm: z.string().nullable(),
  prazoOriginalTexto: z.string(),
  vencido: z.boolean(),
  explicacaoAtraso: z.string().nullable(),
  previsaoAtendimentoEm: z.string().nullable(),
  encaminhadoN2: z.boolean(),
});

export const ChatSnapshotSchema = z.object({
  conversaId: z.string().min(1),
  funcionario: z.object({ nome: z.string(), email: z.email(), iniciais: z.string() }),
  mensagens: z.array(MensagemSchema),
  rascunho: RascunhoSchema.nullable(),
  consulta: z
    .object({
      estado: z.enum(["pronto", "carregando", "erro"]),
      chamados: z.array(ChamadoResumoSchema),
      atualizadoEm: z.string().nullable(),
      origem: z.enum(["atual", "cache"]).nullable(),
      mensagem: z.string().optional(),
    })
    .optional(),
  chamadoSelecionado: ChamadoDetalheSchema.nullable().optional(),
  transferencia: z
    .object({ nivel: z.enum(["N1", "N2"]), previsaoEm: z.string().nullable(), motivo: z.string() })
    .nullable()
    .optional(),
  contagem: z.object({
    usadas: z.number().int().nonnegative(),
    limite: z.number().int().positive(),
  }),
  assistenteOnline: z.boolean(),
  progressoAtual: z.array(z.string()).optional(),
  proximoCursor: z.number().int().nonnegative().optional(),
  carregando: z.boolean().optional(),
  erro: z.string().optional(),
});

const SessaoResponseSchema = z.object({ usuario: UsuarioSchema });
const TurnoAceitoSchema = z.object({ turnoId: z.string().min(1) });
const LogoutResponseSchema = z.object({ ok: z.literal(true) });

export type UsuarioSessao = z.infer<typeof UsuarioSchema>;

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function lerJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function erroDaResposta(response: Response, body: unknown): HttpError {
  const parsed = ApiErroSchema.safeParse(body);
  return new HttpError(
    parsed.success ? parsed.data.erro.mensagem : `Serviço indisponível (${response.status}).`,
    response.status,
  );
}

export async function lerSessao(papel?: "funcionario" | "analista"): Promise<UsuarioSessao | null> {
  const response = await fetch(`/api/sessao${papel ? `?papel=${papel}` : ""}`, {
    cache: "no-store",
    credentials: "same-origin",
  });
  if (response.status === 401) return null;
  const body = await lerJson(response);
  if (!response.ok) throw erroDaResposta(response, body);
  return SessaoResponseSchema.parse(body).usuario;
}

export async function entrar(email: string, senha: string): Promise<UsuarioSessao> {
  const response = await fetch("/api/sessao", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ email, senha }),
  });
  const body = await lerJson(response);
  if (!response.ok) throw erroDaResposta(response, body);
  return SessaoResponseSchema.parse(body).usuario;
}

export async function sair(papel?: "funcionario" | "analista"): Promise<void> {
  const response = await fetch(`/api/sessao${papel ? `?papel=${papel}` : ""}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  const body = await lerJson(response);
  if (!response.ok) throw erroDaResposta(response, body);
  LogoutResponseSchema.parse(body);
}

export async function lerConversa(): Promise<ChatSnapshot> {
  const response = await fetch("/api/conversa", { cache: "no-store", credentials: "same-origin" });
  const body = await lerJson(response);
  if (!response.ok) throw erroDaResposta(response, body);
  return ChatSnapshotSchema.parse(body);
}

export async function enviarEntrada(entrada: Entrada): Promise<string> {
  const validada = EntradaSchema.parse(entrada);
  const response = await fetch("/api/entradas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(validada),
  });
  const body = await lerJson(response);
  if (response.status !== 202) throw erroDaResposta(response, body);
  return TurnoAceitoSchema.parse(body).turnoId;
}

export function lerEventoSnapshot(data: string): ChatSnapshot {
  const raw: unknown = JSON.parse(data);
  return ChatSnapshotSchema.parse(raw);
}
