import type { RegraId } from "./regras";
import { fragmentosSemCitacoes, negadoAntes } from "./texto-intencao";

export type PedidoAtualizacao =
  | { pedidoExplicito: false }
  | { pedidoExplicito: true; tipo: "complementar" | "reabrir"; regraId: RegraId };

const objetos = "(?:chamado|incidente|ticket|solicitacao|inc\\s*\\d+|req\\s*\\d+)";
const complementos = [
  new RegExp(
    `\\b(?:quero|preciso|gostaria|desejo)\\s+(?:de\\s+)?(?:complementar|atualizar|acrescentar|adicionar|incluir)\\b.{0,50}\\b${objetos}\\b`,
    "g",
  ),
  new RegExp(
    `\\b(?:por favor|pode|poderia|me)\\s+(?:me\\s+)?(?:complementar|complemente|atualizar|atualize|acrescentar|acrescente|adicionar|adicione|incluir|inclua)\\b.{0,50}\\b${objetos}\\b`,
    "g",
  ),
  new RegExp(`^(?:complemente|atualize|acrescente|adicione|inclua)\\b.{0,50}\\b${objetos}\\b`, "g"),
];
const reaberturas = [
  /\b(?:quero|preciso|gostaria|desejo)\s+(?:de\s+)?(?:reabrir|reativar)\b/g,
  /\b(?:por favor|pode|poderia|me)\s+(?:me\s+)?(?:reabrir|reabra|reativar|reative)\b/g,
  /^(?:reabra|reative)\b/g,
];

/** Reconhece pedido de rascunho para o chamado em foco; nunca autoriza a escrita. */
export function detectarPedidoAtualizacao(texto: string): PedidoAtualizacao {
  for (const fragmento of fragmentosSemCitacoes(texto)) {
    for (const [tipo, padroes] of [
      ["reabrir", reaberturas],
      ["complementar", complementos],
    ] as const) {
      for (const padrao of padroes) {
        padrao.lastIndex = 0;
        for (const correspondencia of fragmento.matchAll(padrao)) {
          if (negadoAntes(fragmento, correspondencia.index)) continue;
          if (
            /\b(?:nao|nunca|jamais)\s+(?:\w+\s+){0,2}(?:reabrir|reabra|reativar|reative|complementar|atualizar|incluir|adicionar)\b/.test(
              correspondencia[0],
            )
          )
            continue;
          return { pedidoExplicito: true, tipo, regraId: "atualizacao.pedido-explicito" };
        }
      }
    }
  }
  return { pedidoExplicito: false };
}
