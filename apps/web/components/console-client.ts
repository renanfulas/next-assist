import { ApiErroSchema, ComandoConsoleSchema, type ComandoConsole } from "@nexo/shared";
import { z } from "zod";
import { ChatSnapshotSchema, HttpError } from "./live-client";

const EstadoSchema = z.enum(["agent", "aguardando_analista", "analista_atendendo", "encerrada"]);
const FuncionarioSchema = z.object({ nome: z.string(), area: z.string(), iniciais: z.string() });
const ItemSchema = z.object({
  id: z.string(),
  versao: z.number().int().nonnegative(),
  estado: EstadoSchema,
  funcionario: FuncionarioSchema,
  analistaResponsavel: z.string().nullable(),
  nivel: z.enum(["N1", "N2"]).nullable(),
  motivo: z.string().nullable(),
  numeroChamado: z.string().nullable(),
  ultimaMensagem: z.string().nullable(),
  atualizadaEm: z.string(),
  naoLidas: z.number().int().nonnegative(),
});
const DecisaoSchema = ChatSnapshotSchema.shape.mensagens.element.shape.decisao.unwrap();
const MensagemSchema = z.object({
  id: z.string(),
  autor: z.enum(["funcionario", "assistente", "analista", "sistema"]),
  texto: z.string(),
  criadoEm: z.string(),
  decisao: DecisaoSchema.optional(),
});
const ChamadoSchema = z.object({
  numero: z.string(),
  titulo: z.string(),
  status: z.string(),
  prioridade: z.string(),
  categoria: z.string(),
});
const ConversaSchema = z.object({
  id: z.string(),
  versao: z.number().int().nonnegative(),
  estado: EstadoSchema,
  funcionario: FuncionarioSchema,
  analistaResponsavel: z.string().nullable(),
  transferencia: z
    .object({ nivel: z.enum(["N1", "N2"]), motivo: z.string(), previsaoEm: z.string().nullable() })
    .nullable(),
  chamadoFoco: z.string().nullable(),
  mensagens: z.array(MensagemSchema),
  chamados: z.array(ChamadoSchema),
});
const ListaSchema = z.object({ conversas: z.array(ItemSchema) });
const DetalheSchema = z.object({ conversa: ConversaSchema });
const ConflitoSchema = z.object({
  erro: z.object({ codigo: z.literal("VERSAO_CONFLITANTE"), mensagem: z.string() }),
  conversa: ConversaSchema,
});

export type ConsoleItem = z.infer<typeof ItemSchema>;
export type ConsoleConversa = z.infer<typeof ConversaSchema>;
export type FiltroConsole = "todas" | "fila" | "minhas" | "agent";
export type ResultadoComando =
  | { ok: true; conversa: ConsoleConversa }
  | { ok: false; conversa: ConsoleConversa; mensagem: string };

async function corpo(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function erro(response: Response, body: unknown): HttpError {
  const parsed = ApiErroSchema.safeParse(body);
  return new HttpError(
    parsed.success ? parsed.data.erro.mensagem : `Serviço indisponível (${response.status}).`,
    response.status,
  );
}

export async function listarConsole(filtro: FiltroConsole, busca: string): Promise<ConsoleItem[]> {
  const params = new URLSearchParams({ filtro, ...(busca.trim() ? { busca: busca.trim() } : {}) });
  const response = await fetch(`/api/console/conversas?${params}`, {
    cache: "no-store",
    credentials: "same-origin",
  });
  const body = await corpo(response);
  if (!response.ok) throw erro(response, body);
  return ListaSchema.parse(body).conversas;
}

export async function lerConversaConsole(id: string): Promise<ConsoleConversa> {
  const response = await fetch(`/api/console/conversas/${encodeURIComponent(id)}`, {
    cache: "no-store",
    credentials: "same-origin",
  });
  const body = await corpo(response);
  if (!response.ok) throw erro(response, body);
  return DetalheSchema.parse(body).conversa;
}

export async function enviarComandoConsole(
  id: string,
  comando: ComandoConsole,
): Promise<ResultadoComando> {
  const validado = ComandoConsoleSchema.parse(comando);
  const response = await fetch(`/api/console/conversas/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(validado),
  });
  const body = await corpo(response);
  if (response.status === 409) {
    const conflito = ConflitoSchema.parse(body);
    return { ok: false, conversa: conflito.conversa, mensagem: conflito.erro.mensagem };
  }
  if (!response.ok) throw erro(response, body);
  return { ok: true, conversa: DetalheSchema.parse(body).conversa };
}
