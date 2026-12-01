import type { CampoObrigatorio } from "./rascunho";
import { POLITICA, type RegraId } from "./regras";

export type ContagemPerguntas = {
  perguntasFeitas: number;
  /** O orçamento acabou: oferecer um analista em vez de só perguntar de novo. */
  esgotado: boolean;
  regraIds: RegraId[];
};

/**
 * Conta mais uma pergunta quando a nova revisão do rascunho ainda tem campo obrigatório faltando.
 * Esgotar o orçamento nunca libera a criação: só muda a resposta para oferecer ajuda humana.
 */
export function contarPergunta(
  perguntasFeitas: number | undefined,
  faltando: readonly CampoObrigatorio[],
): ContagemPerguntas {
  const feitas = perguntasFeitas ?? 0;
  if (!Number.isInteger(feitas) || feitas < 0) throw new Error("Contagem de perguntas inválida.");
  if (faltando.length === 0) return { perguntasFeitas: feitas, esgotado: false, regraIds: [] };
  const total = feitas + 1;
  const esgotado = total >= POLITICA.orcamentoPerguntas;
  return {
    perguntasFeitas: total,
    esgotado,
    regraIds: esgotado ? ["abertura.orcamento-perguntas"] : [],
  };
}
