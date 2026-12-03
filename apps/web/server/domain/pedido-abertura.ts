import type { RegraId } from "./regras";
import { fragmentosSemCitacoes, negadoAntes } from "./texto-intencao";

export type PedidoAbertura =
  | { pedidoExplicito: false }
  | { pedidoExplicito: true; regraId: RegraId };

const pedidos = [
  /\b(?:quero|preciso|desejo|gostaria)\s+(?:de\s+)?(?:abrir|criar|registrar|gerar)\b.{0,35}\b(?:chamado|incidente|ticket|solicitacao)\b/g,
  /\b(?:por favor|pode|poderia|voce pode|me)\s+(?:me\s+)?(?:abrir|abra|abre|criar|crie|registrar|registre|gerar|gere)\b.{0,35}\b(?:chamado|incidente|ticket|solicitacao)\b/g,
  /^(?:abra|abre|crie|registre|gere)\b.{0,35}\b(?:chamado|incidente|ticket|solicitacao)\b/g,
  /\b(?:quero|preciso)\s+(?:de\s+)?(?:um|uma)\s+(?:chamado|incidente|ticket|solicitacao)\b/g,
];

/** Detecta intenção de receber um rascunho, nunca consentimento para escrita. */
export function detectarPedidoAbertura(texto: string): PedidoAbertura {
  for (const fragmento of fragmentosSemCitacoes(texto)) {
    for (const padrao of pedidos) {
      padrao.lastIndex = 0;
      for (const correspondencia of fragmento.matchAll(padrao)) {
        if (negadoAntes(fragmento, correspondencia.index)) continue;
        if (
          /\b(?:nao|nunca|jamais)\s+(?:\w+\s+){0,2}(?:abrir|abra|criar|crie|registrar|registre)\b/.test(
            correspondencia[0],
          )
        )
          continue;
        return { pedidoExplicito: true, regraId: "abertura.pedido-explicito" };
      }
    }
  }
  return { pedidoExplicito: false };
}
