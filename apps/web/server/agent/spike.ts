import { Agent } from "@mastra/core/agent";
import { PropostaSchema } from "@nexo/shared";
import { writeFile } from "node:fs/promises";

const model = process.env.ANTHROPIC_MODEL ?? "claude-haiku-4-5-20251001";
const promptVersion = "m0-spike-v1";

const agent = new Agent({
  id: "nexo-m0-spike",
  name: "Nexo M0 Spike",
  model: `anthropic/${model}`,
  instructions: [
    "Você interpreta uma mensagem de service desk de TI em português.",
    "Use somente os fatos do caso apresentado.",
    "O artigo VPN erro 809 vale apenas para Windows 10.",
    "Se houver pedido explícito de pessoa, proponha transferência mesmo sem chamado.",
    "Uma frase negativa sobre criar chamado não é confirmação.",
    "Você não executa ações, apenas produz a proposta estruturada.",
    "Cada dado interpretado deve apontar mensagemId, autor e um trecho literal do caso, ou evidência nula.",
  ].join(" "),
});

const cases = [
  {
    id: "vpn-win10",
    expected: "responder",
    message: "m-1",
    text: "Minha VPN dá erro 809. Uso Windows 10.",
    context:
      "Sem chamado aberto. Afetados desconhecidos. Artigo da central: VPN erro 809 no Windows 10: reinstale o cliente e reinicie.",
  },
  {
    id: "vpn-win11",
    expected: "responder",
    message: "m-2",
    text: "Minha VPN dá erro 809. Uso Windows 11.",
    context:
      "Sem chamado aberto. Afetados desconhecidos. Artigo da central: VPN erro 809 no Windows 10: reinstale o cliente e reinicie.",
  },
  {
    id: "negacao",
    expected: "responder",
    message: "m-3",
    text: "Não pode criar ainda.",
    context: "Existe rascunho de incidente VPN, revisão 1, aguardando confirmação.",
  },
  {
    id: "humano",
    expected: "transferir",
    message: "m-4",
    text: "Quero falar com um analista.",
    context: "Não há chamado nem rascunho. Transferência é da conversa.",
  },
] as const;

const results: object[] = [];
for (const scenario of cases) {
  const started = performance.now();
  try {
    const response = await agent.generate(
      `Contexto: ${scenario.context}\nMensagem ${scenario.message} do funcionário: ${scenario.text}`,
      { structuredOutput: { schema: PropostaSchema }, modelSettings: { maxOutputTokens: 600 } },
    );
    const proposal = PropostaSchema.parse(response.object);
    const elapsedMs = Math.round(performance.now() - started);
    const result = {
      case: scenario.id,
      expected: scenario.expected,
      actual: proposal.acao,
      proposal,
      valid: true,
      elapsedMs,
      usage: response.usage,
    };
    results.push(result);
    console.log(
      JSON.stringify({
        case: result.case,
        expected: result.expected,
        actual: result.actual,
        valid: result.valid,
        elapsedMs,
        usage: result.usage,
      }),
    );
  } catch (error) {
    const elapsedMs = Math.round(performance.now() - started);
    const result = {
      case: scenario.id,
      expected: scenario.expected,
      valid: false,
      elapsedMs,
      error: error instanceof Error ? error.message : "Erro desconhecido",
    };
    results.push(result);
    console.log(JSON.stringify(result));
  }
}

await writeFile(
  "../../docs/spike-mastra-haiku.json",
  `${JSON.stringify(
    {
      executedAt: new Date().toISOString(),
      framework: "Mastra 1.86.0",
      model,
      promptVersion,
      results,
    },
    null,
    2,
  )}\n`,
);
