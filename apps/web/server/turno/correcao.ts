import type { Proposta } from "@nexo/shared";
import type { Decisao } from "../kernel/decidir";

const acoesEquivalentes: Partial<Record<Proposta["acao"], Decisao["acao"]>> = {
  responder: "responder",
  propor_rascunho: "rascunho",
  confirmar_rascunho: "confirmar",
  transferir: "transferir",
};

/** Os verbos da proposta e do kernel têm contratos diferentes. */
export function correcaoDaProposta(
  proposta: Proposta | undefined,
  decisao: Pick<Decisao, "acao" | "regras">,
): { proposto: string; aplicado: string; regra: string } | null {
  if (!proposta || acoesEquivalentes[proposta.acao] === decisao.acao) return null;
  return {
    proposto: proposta.acao,
    aplicado: decisao.acao,
    regra: decisao.regras.join(", ") || "kernel.guardas",
  };
}
