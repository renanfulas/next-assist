import type { EstadoConversa, Operacao, Rascunho } from "@nexo/shared";
import type { AvaliacaoDuplicidade } from "../domain/duplicidade";
import type { Decisao } from "./decidir-tipos";
import type { RespostaKernel } from "./respostas";

export function resultado(
  estado: EstadoConversa,
  acao: Decisao["acao"],
  resposta: RespostaKernel,
  regras: Decisao["regras"] = [],
  operacao: Operacao | null = null,
): Decisao {
  return { estado, acao, resposta, regras, operacao };
}

export function comRascunho(estado: EstadoConversa, rascunho: Rascunho | null): EstadoConversa {
  return { ...estado, versao: estado.versao + 1, rascunho };
}

export function paraAnalista(estado: EstadoConversa): EstadoConversa {
  return { ...estado, estado: "aguardando_analista", versao: estado.versao + 1 };
}

export function tipoDaOperacao(
  duplicidade: AvaliacaoDuplicidade,
): "criar_chamado" | "atualizar_chamado" | "reabrir_chamado" {
  if (duplicidade.acao === "atualizar") return "atualizar_chamado";
  if (duplicidade.acao === "reabrir") return "reabrir_chamado";
  return "criar_chamado";
}
