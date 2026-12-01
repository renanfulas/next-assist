import type { Cenario } from "./evaluate.js";
import type { CenarioReal } from "./real-suite.js";

/** Impede usar resultado real de uma entrada com texto, rascunho ou equipamento diferente. */
export function validarCorrespondenciaReal(cenario: Cenario, caso: CenarioReal): void {
  const esperado = cenario.realCase;
  if (
    !esperado ||
    esperado.id !== caso.id ||
    cenario.entrada !== caso.texto ||
    esperado.rascunho !== (caso.rascunho ?? false) ||
    esperado.sistemaEquipamento !== (caso.sistemaEquipamento ?? null)
  ) {
    throw new Error(`Mapeamento real inválido para ${cenario.id}.`);
  }
}
