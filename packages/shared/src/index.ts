import { z } from "zod";

export const PapelSchema = z.enum(["funcionario", "analista"]);
export const PrioridadeSchema = z.enum(["critica", "alta", "media", "baixa"]);
export const EstadoAtendimentoSchema = z.enum([
  "agent",
  "aguardando_analista",
  "analista_atendendo",
  "encerrada",
]);

export const TipoChamadoSchema = z.enum(["INC", "REQ"]);
export const CategoriaChamadoSchema = z.enum([
  "Acesso",
  "Rede e VPN",
  "Hardware",
  "Software",
  "E-mail",
  "Outros",
]);
export const AfetadosSchema = z.enum(["pessoa", "equipe", "empresa"]);
export const UrgenciaSchema = z.enum([
  "parado",
  "compromisso_hoje",
  "com_alternativa",
  "sem_urgencia",
]);
export const AcaoAlvoRascunhoSchema = z.enum([
  "criar_chamado",
  "atualizar_chamado",
  "reabrir_chamado",
]);

/** Campos que o funcionário pode editar no cartão do rascunho. Um rascunho é parcial por natureza. */
export const CamposEditaveisRascunhoSchema = z
  .object({
    titulo: z.string(),
    descricao: z.string(),
    tipo: TipoChamadoSchema,
    categoria: CategoriaChamadoSchema,
    afetados: AfetadosSchema,
  })
  .partial();
export const CAMPOS_EDITAVEIS_RASCUNHO = CamposEditaveisRascunhoSchema.keyof().options;

/** Campos do rascunho: os editáveis mais o que o servidor calcula (prioridade, destino, origem). */
export const CamposRascunhoSchema = CamposEditaveisRascunhoSchema.extend({
  impacto: AfetadosSchema.nullable().optional(),
  urgencia: UrgenciaSchema.nullable().optional(),
  prioridade: PrioridadeSchema.nullable().optional(),
  acaoAlvo: AcaoAlvoRascunhoSchema.optional(),
  numeroChamadoAlvo: z.string().min(1).nullable().optional(),
  criadoEm: z.string().datetime().optional(),
  /** Perguntas já feitas com campo obrigatório faltando; o servidor conta, ninguém edita. */
  perguntasFeitas: z.number().int().nonnegative().optional(),
});

export const RascunhoSchema = z.object({
  id: z.string().min(1),
  revisao: z.number().int().positive(),
  campos: CamposRascunhoSchema,
});

export const EntradaBaseSchema = z.object({
  conversaId: z.string().min(1),
  clienteId: z.string().uuid(),
});

export const MensagemSchema = EntradaBaseSchema.extend({
  tipo: z.literal("mensagem"),
  texto: z.string().trim().min(1),
  revisaoApresentada: z
    .object({ rascunhoId: z.string().min(1), revisao: z.number().int().positive() })
    .nullable()
    .optional(),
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
  campos: CamposEditaveisRascunhoSchema,
});

export const CancelarRascunhoSchema = EntradaBaseSchema.extend({
  tipo: z.literal("cancelar_rascunho"),
  rascunhoId: z.string().min(1),
  revisao: z.number().int().positive(),
});

export const PedirAnalistaSchema = EntradaBaseSchema.extend({
  tipo: z.literal("pedir_analista"),
});

export const RespostaRapidaSchema = EntradaBaseSchema.extend({
  tipo: z.literal("resposta_rapida"),
  opcaoId: z.string().min(1),
});

export const SelecionarChamadoSchema = EntradaBaseSchema.extend({
  tipo: z.literal("selecionar_chamado"),
  numeroChamado: z.string().min(1),
});

export const EntradaSchema = z.discriminatedUnion("tipo", [
  MensagemSchema,
  ConfirmarRascunhoSchema,
  EditarRascunhoSchema,
  CancelarRascunhoSchema,
  PedirAnalistaSchema,
  RespostaRapidaSchema,
  SelecionarChamadoSchema,
]);

export const EvidenciaSchema = z.object({
  mensagemId: z.string().min(1),
  autor: PapelSchema,
  trecho: z.string().min(1),
});

export const DadoInterpretadoSchema = z.object({
  campo: z.string().min(1),
  valor: z.string(),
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
    "confirmar_rascunho",
    "cancelar_rascunho",
    "transferir",
    "fora_de_escopo",
  ]),
  conteudoSugerido: z.string().optional(),
  pendencia: z.string().optional(),
  consentimento: z
    .object({
      rascunhoId: z.string().min(1),
      revisao: z.number().int().positive(),
      evidencia: EvidenciaSchema,
    })
    .optional(),
});

export const ComandoConsoleSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("assumir"), versaoEsperada: z.number().int().nonnegative() }),
  z.object({
    tipo: z.literal("devolver"),
    versaoEsperada: z.number().int().nonnegative(),
    nota: z.string(),
  }),
  z.object({
    tipo: z.literal("encerrar"),
    versaoEsperada: z.number().int().nonnegative(),
    resolverChamado: z.boolean(),
  }),
  z.object({
    tipo: z.literal("mensagem_analista"),
    versaoEsperada: z.number().int().nonnegative(),
    texto: z.string().trim().min(1),
  }),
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
  rascunho: RascunhoSchema.nullable(),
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
  calendario: z.object({ fuso: z.string().min(1), feriados: z.array(z.string()) }),
  contextoUsado: z.record(z.string(), z.unknown()),
  desfecho: z.enum(["decidido", "rejeitado", "descartado", "falha"]),
  entendeu: PropostaSchema.shape.entendeu.nullable(),
  consultou: z.array(
    z.object({ etapa: z.string(), resumo: z.string(), ms: z.number().nonnegative() }),
  ),
  descartes: PropostaSchema.shape.descartes,
  decidiu: z.object({ acao: z.string(), regras: z.array(z.string()) }).nullable(),
  correcoes: z.array(z.object({ proposto: z.string(), aplicado: z.string(), regra: z.string() })),
  seguranca: z
    .object({
      valor: z.number().min(0).max(1),
      componentes: z.array(z.object({ rotulo: z.string(), delta: z.number() })),
    })
    .nullable(),
  contrafactuais: z.array(z.object({ se: z.string(), entao: z.string() })),
  custo: z.object({
    tokensEntrada: z.number().int().nonnegative(),
    tokensSaida: z.number().int().nonnegative(),
    cacheados: z.number().int().nonnegative(),
    usd: z.number().nonnegative().nullable(),
  }),
  latencia: z.record(z.string(), z.number().nonnegative()),
  origem: z.record(z.string(), z.enum(["IA", "Regra"])),
  operacoes: z.array(OperacaoSchema),
  recibos: z.array(ReciboSchema),
});

export const ProjecaoConversaSchema = z.object({
  conversaId: z.string().min(1),
  versao: z.number().int().nonnegative(),
  estado: EstadoAtendimentoSchema,
  rascunho: EstadoConversaSchema.shape.rascunho,
  etiquetas: z.array(
    z.object({ id: z.string(), texto: z.string(), origem: z.enum(["IA", "Regra"]) }),
  ),
  eventos: z.array(EventoSchema),
  proximoCursor: z.number().int().nonnegative(),
});

export const ConflitoConsoleSchema = z.object({
  erro: z.object({ codigo: z.literal("VERSAO_CONFLITANTE"), mensagem: z.string() }),
  conversa: ProjecaoConversaSchema,
});

export const CriarChamadoRequestSchema = z.object({
  tipo: TipoChamadoSchema,
  donoId: z.string().min(1),
  titulo: z.string().trim().min(1),
  descricao: z.string().trim().min(1),
  categoria: CategoriaChamadoSchema,
  prioridade: PrioridadeSchema,
  afetados: AfetadosSchema,
});

export const ChamadoSchema = CriarChamadoRequestSchema.extend({
  numero: z.string().min(1),
  status: z.enum(["aberto", "aguardando_analista", "em_andamento", "resolvido"]),
  abertoEm: z.string().datetime(),
  atualizadoEm: z.string().datetime(),
  resolvidoEm: z.string().datetime().nullable(),
  prazoRespostaEm: z.string().datetime().nullable(),
});

export const AtualizarChamadoRequestSchema = z.object({
  texto: z.string().trim().min(1),
});

export const ReabrirChamadoRequestSchema = z.object({
  motivo: z.string().trim().min(1),
});

export const ListaChamadosSchema = z.object({ chamados: z.array(ChamadoSchema) });
export const ChamadoRespostaSchema = z.object({ chamado: ChamadoSchema });
export const EscritaChamadoRespostaSchema = z.object({
  recibo: ReciboSchema,
  chamado: ChamadoSchema,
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
export type CamposEditaveisRascunho = z.infer<typeof CamposEditaveisRascunhoSchema>;
export type CamposRascunho = z.infer<typeof CamposRascunhoSchema>;
export type Rascunho = z.infer<typeof RascunhoSchema>;
export type Proposta = z.infer<typeof PropostaSchema>;
export type ComandoConsole = z.infer<typeof ComandoConsoleSchema>;
export type Operacao = z.infer<typeof OperacaoSchema>;
export type Recibo = z.infer<typeof ReciboSchema>;
export type Evento = z.infer<typeof EventoSchema>;
export type EstadoConversa = z.infer<typeof EstadoConversaSchema>;
export type RegistroDeDecisao = z.infer<typeof RegistroDeDecisaoSchema>;
export type ProjecaoConversa = z.infer<typeof ProjecaoConversaSchema>;
export type CriarChamadoRequest = z.infer<typeof CriarChamadoRequestSchema>;
export type Chamado = z.infer<typeof ChamadoSchema>;
export type AtualizarChamadoRequest = z.infer<typeof AtualizarChamadoRequestSchema>;
export type ReabrirChamadoRequest = z.infer<typeof ReabrirChamadoRequestSchema>;
export type SincronizarStatusRequest = z.infer<typeof SincronizarStatusRequestSchema>;
