import type { RegistroDeDecisao } from "@nexo/shared";
import { z } from "zod";

/** Oculta o texto livre do modelo na cópia enviada ao navegador, mantendo o registro bruto no banco. */
export function projetarRegistroParaInterface(registro: RegistroDeDecisao): RegistroDeDecisao {
  const contextoUsado = { ...registro.contextoUsado };
  const proposta = z.record(z.string(), z.unknown()).safeParse(contextoUsado.propostaObservada);
  if (!proposta.success || !("conteudoSugerido" in proposta.data)) return registro;

  const { conteudoSugerido: _conteudoInterno, ...propostaPublica } = proposta.data;
  contextoUsado.propostaObservada = propostaPublica;
  return { ...registro, contextoUsado };
}
