import { z } from "zod";

export const PapelSchema = z.enum(["funcionario", "analista"]);
export const PrioridadeSchema = z.enum(["critica", "alta", "media", "baixa"]);
export const EstadoAtendimentoSchema = z.enum([
  "agent",
  "aguardando_analista",
  "analista_atendendo",
  "encerrada",
]);

export const EntradaBaseSchema = z.object({
  conversaId: z.string().min(1),
  clienteId: z.string().uuid(),
});

export const MensagemSchema = EntradaBaseSchema.extend({
  tipo: z.literal("mensagem"),
  texto: z.string().trim().min(1),
});

export const ConfirmarRascunhoSchema = EntradaBaseSchema.extend({
  tipo: z.literal("confirmar_rascunho"),
  rascunhoId: z.string().min(1),
  revisao: z.number().int().positive(),
});

export const EditarRascunhoSchema = EntradaBaseSchema.extend({
  tipo: z.literal("editar_rascunho"),
  rascunhoId: z.string().min(1),
  revisaoEsperada: z.number().int().positive(),
  campos: z.record(z.string(), z.unknown()),
});

export const CancelarRascunhoSchema = EntradaBaseSchema.extend({
  tipo: z.literal("cancelar_rascunho"),
  rascunhoId: z.string().min(1),
  revisao: z.number().int().positive(),
});

export const PedirAnalistaSchema = EntradaBaseSchema.extend({
  tipo: z.literal("pedir_analista"),
  resumo: z.string().trim().min(1),
});

export const EntradaSchema = z.discriminatedUnion("tipo", [
  MensagemSchema,
  ConfirmarRascunhoSchema,
  EditarRascunhoSchema,
  CancelarRascunhoSchema,
  PedirAnalistaSchema,
]);

export const EvidenciaSchema = z.object({
  mensagemId: z.string().min(1),
  autor: PapelSchema,
  trecho: z.string().min(1),
});

export const DadoInterpretadoSchema = z.object({
  campo: z.string().min(1),
  valor: z.unknown(),
  evidencia: EvidenciaSchema.nullable(),
});

export const PropostaSchema = z.object({
  entendeu: z.object({
    intencao: z.string().min(1),
    resumo: z.string().min(1),
    dados: z.array(DadoInterpretadoSchema),
    incertos: z.array(z.string()),
  }),
  descartes: z.array(z.object({ oQue: z.string(), motivo: z.string() })),
  sinais: z.object({ confianca: z.number().min(0).max(1), motivo: z.string() }),
  acao: z.enum([
    "responder",
    "propor_rascunho",
    "transferir",
    "fora_de_escopo",
  ]),
  conteudoSugerido: z.string().optional(),
});

export const ComandoConsoleSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("assumir"), versaoEsperada: z.number().int().nonnegative() }),
  z.object({ tipo: z.literal("devolver"), versaoEsperada: z.number().int().nonnegative(), nota: z.string() }),
  z.object({ tipo: z.literal("encerrar"), versaoEsperada: z.number().int().nonnegative(), resolverChamado: z.boolean() }),
  z.object({ tipo: z.literal("mensagem_analista"), versaoEsperada: z.number().int().nonnegative(), texto: z.string().trim().min(1) }),
]);

export const OperacaoSchema = z.object({
  operacaoId: z.string().uuid(),
  conversaId: z.string().min(1),
  rascunhoId: z.string().min(1).nullable(),
  revisao: z.number().int().positive().nullable(),
  sequencia: z.number().int().positive().nullable(),
  tipo: z.enum(["criar_chamado", "atualizar_chamado", "reabrir_chamado", "sincronizar_status"]),
  donoId: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
});

export const ReciboSchema = z.object({
  operacaoId: z.string().uuid(),
  resultado: z.enum(["aplicada", "superada"]),
  numeroChamado: z.string().nullable(),
});

export const EventoSchema = z.object({
  eventoId: z.number().int().positive(),
  conversaId: z.string().min(1),
  versao: z.number().int().nonnegative(),
  tipo: z.string().min(1),
  dados: z.record(z.string(), z.unknown()),
});

export const EstadoConversaSchema = z.object({
  conversaId: z.string().min(1),
  versao: z.number().int().nonnegative(),
  estado: EstadoAtendimentoSchema,
  funcionarioId: z.string().min(1),
  analistaResponsavel: z.string().min(1).nullable(),
  rascunho: z.object({
    id: z.string().min(1),
    revisao: z.number().int().positive(),
    campos: z.record(z.string(), z.unknown()),
  }).nullable(),
});

export const RegistroDeDecisaoSchema = z.object({
  turnoId: z.string().min(1),
  versaoContrato: z.string().min(1),
  versaoRegras: z.string().min(1),
  versaoPrompt: z.string().nullable(),
  modelo: z.string().nullable(),
  estadoAnterior: EstadoConversaSchema,
  entradaEfetiva: EntradaSchema,
  agora: z.string().datetime(),
  contextoUsado: z.record(z.string(), z.unknown()),
  decisao: z.record(z.string(), z.unknown()),
  operacoes: z.array(OperacaoSchema),
  recibos: z.array(ReciboSchema),
});

export const CriarChamadoRequestSchema = z.object({
  tipo: z.enum(["INC", "REQ"]),
  donoId: z.string().min(1),
  titulo: z.string().trim().min(1),
  descricao: z.string().trim().min(1),
  categoria: z.enum(["Acesso", "Rede e VPN", "Hardware", "Software", "E-mail", "Outros"]),
  prioridade: PrioridadeSchema,
  afetados: z.enum(["pessoa", "equipe", "empresa"]),
});

export const SincronizarStatusRequestSchema = z.object({
  conversaId: z.string().min(1),
  numeroChamado: z.string().min(1),
  sequencia: z.number().int().positive(),
  statusDesejado: z.enum(["aguardando_analista", "em_andamento", "resolvido"]),
});

export const ApiErroSchema = z.object({
  erro: z.object({ codigo: z.string(), mensagem: z.string() }),
});

export type Entrada = z.infer<typeof EntradaSchema>;
export type Proposta = z.infer<typeof PropostaSchema>;
export type ComandoConsole = z.infer<typeof ComandoConsoleSchema>;
export type Operacao = z.infer<typeof OperacaoSchema>;
export type Recibo = z.infer<typeof ReciboSchema>;
export type Evento = z.infer<typeof EventoSchema>;
export type EstadoConversa = z.infer<typeof EstadoConversaSchema>;
export type RegistroDeDecisao = z.infer<typeof RegistroDeDecisaoSchema>;
export type CriarChamadoRequest = z.infer<typeof CriarChamadoRequestSchema>;
export type SincronizarStatusRequest = z.infer<typeof SincronizarStatusRequestSchema>;
