import type { RegraId } from "./regras";

export type PedidoHumano =
  | { pedidoExplicito: false }
  | { pedidoExplicito: true; regraId: RegraId };

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

function retirarCitacoes(texto: string): string {
  return texto
    .replace(/^\s*>.*$/gm, " ")
    .replace(/"[^"]*"|“[^”]*”|'[^']*'|‘[^’]*’|`[^`]*`/g, " ");
}

const pedidos = [
  /\b(?:quero|preciso|prefiro|desejo|gostaria)\s+(?:muito\s+|de\s+)?(?:falar|conversar|ser atendido|ser atendida|atendimento|ajuda)\b.{0,35}\b(?:analista|atendente|humano|humana|pessoa|suporte|alguem)\b/g,
  /\b(?:quero|preciso|prefiro|desejo)\s+(?:um|uma|o|a)?\s*(?:analista|atendente|humano|humana|pessoa do suporte)\b/g,
  /\b(?:por favor|pode|poderia|me)\s+(?:me\s+)?(?:transferir|transfira|encaminhar|encaminhe|chamar|chame|passar|passe|conectar|conecte)\b.{0,35}\b(?:analista|atendente|humano|humana|pessoa|suporte|alguem)\b/g,
  /^falar com (?:um |uma )?(?:analista|atendente|humano|humana|pessoa|alguem)\b/g,
];

function negadoAntesDoPedido(fragmento: string, inicio: number): boolean {
  const antes = fragmento.slice(0, inicio);
  return /\b(?:nao|nunca|jamais)(?:\s+\w+){0,3}\s*$/.test(antes);
}

/** Inspeciona a mensagem autenticada completa, sem depender da ação proposta pelo modelo. */
export function detectarPedidoHumano(texto: string): PedidoHumano {
  const semCitacoes = retirarCitacoes(texto);
  for (const fragmentoOriginal of semCitacoes.split(/[.!?;,\n]+/)) {
    const fragmento = normalizar(fragmentoOriginal);
    if (!fragmento) continue;
    for (const padrao of pedidos) {
      padrao.lastIndex = 0;
      for (const correspondencia of fragmento.matchAll(padrao)) {
        if (negadoAntesDoPedido(fragmento, correspondencia.index)) continue;
        if (/\b(?:nao|nunca|jamais)\s+(?:\w+\s+){0,2}(?:falar|conversar|transferir|transfira|chamar|chame)\b/.test(correspondencia[0])) continue;
        return { pedidoExplicito: true, regraId: "transferencia.pedido-explicito" };
      }
    }
  }
  return { pedidoExplicito: false };
}
