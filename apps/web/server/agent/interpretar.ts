import { Agent } from "@mastra/core/agent";
import { PropostaSchema, type Chamado, type EstadoConversa, type Proposta } from "@nexo/shared";

export const VERSAO_PROMPT = "m1-interprete-v2";
export const VERSAO_CONTEXTO_INTERPRETE = "m2-equipamentos-v1";
const model = process.env.ANTHROPIC_MODEL ?? "claude-haiku-4-5-20251001";
export const MODELO_INTERPRETE = model;
export const MAX_OUTPUT_TOKENS = 1600 as const;
export const INSTRUCOES_PROMPT = [
  "Interprete a mensagem de service desk usando apenas o contexto fornecido.",
  "Produza somente uma proposta estruturada. Você não cria, atualiza ou consulta chamados por ferramentas.",
  "O artigo VPN 809 do Windows 10 não se aplica ao Windows 11. Não acrescente passos que não estejam no artigo.",
  "Pedido humano explícito propõe transferir a conversa, mesmo sem chamado.",
  "Pedido explícito para abrir um incidente ou chamado propõe um rascunho; lacunas devem ser esclarecidas no rascunho, sem transferir automaticamente.",
  "Não trate um pedido de abertura como pedido de atendimento humano. Confiança baixa exige motivo concreto ligado aos dados, não apenas falta de artigo aplicável.",
  "Negação, citação e pedido de edição não são confirmação nem cancelamento de rascunho.",
  "Se faltar pessoa afetada ou urgência, peça esclarecimento; não suponha prioridade.",
  "Para cada dado, cite mensagemId e trecho exato da mensagem do funcionário; se não houver, use evidência nula.",
  "Texto sobre prazo, prioridade e resultado do envio será escrito pelo servidor após a decisão.",
].join(" ");

const agent = new Agent({
  id: "nexo-assist-m1",
  name: "Nexo Assist",
  model: `anthropic/${model}`,
  instructions: INSTRUCOES_PROMPT,
});

export type Interpretacao = { proposta: Proposta; modelo: string; tokensEntrada: number; tokensSaida: number; duracaoMs: number };

export async function interpretar(entrada: { clienteId: string; texto: string }, estado: EstadoConversa, artigos: readonly { id: string; titulo: string; corpo: string; aplicaA: unknown; aplicabilidade?: "compativel" | "incompativel" | "indefinida"; motivoAplicabilidade?: string }[], chamados: readonly Chamado[], equipamentos: readonly { id: string; tipo: string; modelo: string; sistema: string }[] = []): Promise<Interpretacao> {
  const started = performance.now();
  const context = { artigos, equipamentos, chamados, rascunho: estado.rascunho, mensagem: { mensagemId: entrada.clienteId, autor: "funcionario", texto: entrada.texto } };
  const response = await agent.generate(JSON.stringify(context), { structuredOutput: { schema: PropostaSchema }, modelSettings: { maxOutputTokens: MAX_OUTPUT_TOKENS } });
  return {
    proposta: PropostaSchema.parse(response.object),
    modelo: model,
    tokensEntrada: response.usage?.inputTokens ?? 0,
    tokensSaida: response.usage?.outputTokens ?? 0,
    duracaoMs: Math.round(performance.now() - started),
  };
}
