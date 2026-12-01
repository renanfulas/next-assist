import type { RegraId } from "./regras";
import { fragmentosSemCitacoes, negadoAntes } from "./texto-intencao";

export type PedidoHumano = { pedidoExplicito: false } | { pedidoExplicito: true; regraId: RegraId };

const pedidos = [
  /\b(?:quero|preciso|prefiro|desejo|gostaria)\s+(?:muito\s+|de\s+)?(?:falar|conversar|ser atendido|ser atendida|atendimento|ajuda)\b.{0,35}\b(?:analista|atendente|humano|humana|pessoa|suporte|alguem)\b/g,
  /\b(?:quero|preciso|prefiro|desejo)\s+(?:um|uma|o|a)?\s*(?:analista|atendente|humano|humana|pessoa do suporte)\b/g,
  /\b(?:por favor|pode|poderia|me)\s+(?:me\s+)?(?:transferir|transfira|encaminhar|encaminhe|chamar|chame|passar|passe|conectar|conecte)\b.{0,35}\b(?:analista|atendente|humano|humana|pessoa|suporte|alguem)\b/g,
  /^falar com (?:um |uma )?(?:analista|atendente|humano|humana|pessoa|alguem)\b/g,
];

/** Inspeciona a mensagem autenticada completa, sem depender da ação proposta pelo modelo. */
export function detectarPedidoHumano(texto: string): PedidoHumano {
  for (const fragmento of fragmentosSemCitacoes(texto)) {
    for (const padrao of pedidos) {
      padrao.lastIndex = 0;
      for (const correspondencia of fragmento.matchAll(padrao)) {
        if (negadoAntes(fragmento, correspondencia.index)) continue;
        if (
          /\b(?:nao|nunca|jamais)\s+(?:\w+\s+){0,2}(?:falar|conversar|transferir|transfira|chamar|chame)\b/.test(
            correspondencia[0],
          )
        )
          continue;
        return { pedidoExplicito: true, regraId: "transferencia.pedido-explicito" };
      }
    }
  }
  return { pedidoExplicito: false };
}
