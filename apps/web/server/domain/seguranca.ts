import type { ExtracaoProposta } from "./evidencia";
import { POLITICA, type RegraId } from "./regras";

export type EntradaSeguranca = {
  confiancaModelo: number;
  extracao: Pick<ExtracaoProposta, "verificados" | "rejeitados"> | null;
  camposObrigatoriosFaltando: readonly string[];
  candidatosAmbiguos: number;
  propostaCorrigida: boolean;
  decisaoRejeitada: boolean;
};

export type AvaliacaoSeguranca = {
  valor: number;
  componentes: Array<{ rotulo: string; delta: number }>;
};

/** Indicador heurístico para explicar a decisão. Não representa probabilidade calibrada de acerto. */
export function avaliarSeguranca(entrada: EntradaSeguranca): AvaliacaoSeguranca {
  if (
    !Number.isFinite(entrada.confiancaModelo) ||
    entrada.confiancaModelo < 0 ||
    entrada.confiancaModelo > 1
  ) {
    throw new Error("Confiança do modelo fora do intervalo de 0 a 1.");
  }
  if (!Number.isInteger(entrada.candidatosAmbiguos) || entrada.candidatosAmbiguos < 0) {
    throw new Error("Quantidade de candidatos ambíguos inválida.");
  }
  const componentes: AvaliacaoSeguranca["componentes"] = [
    { rotulo: "Autoavaliação do modelo (não calibrada)", delta: entrada.confiancaModelo },
  ];
  const verificados = entrada.extracao?.verificados.length ?? 0;
  if (verificados > 0)
    componentes.push({
      rotulo: `${verificados} dado(s) com origem verificada; isso não comprova o sentido`,
      delta: 0,
    });
  const rejeitados = entrada.extracao?.rejeitados.length ?? 0;
  if (rejeitados > 0)
    componentes.push({
      rotulo: `${rejeitados} dado(s) sem evidência aceita`,
      delta: -Math.min(rejeitados, 2) * 0.12,
    });
  const faltando = [...new Set(entrada.camposObrigatoriosFaltando)];
  if (faltando.length > 0)
    componentes.push({
      rotulo: `Campos obrigatórios pendentes: ${faltando.join(", ")}`,
      delta: -Math.min(faltando.length, 3) * 0.06,
    });
  if (entrada.candidatosAmbiguos > 0)
    componentes.push({
      rotulo: `${entrada.candidatosAmbiguos} chamado(s) candidato(s); destino ainda ambíguo`,
      delta: -0.15,
    });
  if (entrada.propostaCorrigida)
    componentes.push({ rotulo: "A proposta do modelo foi corrigida pelo kernel", delta: -0.12 });
  if (entrada.decisaoRejeitada)
    componentes.push({ rotulo: "A ação proposta foi rejeitada pelo kernel", delta: -0.2 });
  const soma = componentes.reduce((total, item) => total + item.delta, 0);
  return { valor: Math.max(0, Math.min(1, Math.round(soma * 100) / 100)), componentes };
}

/** Política operacional sobre o indicador heurístico; não interpreta a confiança bruta do modelo. */
export function avaliarBaixaConfianca(valor: number): {
  transferir: boolean;
  regraIds: RegraId[];
  motivo: string | null;
} {
  if (!Number.isFinite(valor) || valor < 0 || valor > 1)
    throw new Error("Indicador de segurança inválido.");
  if (valor >= POLITICA.limiarSeguranca) return { transferir: false, regraIds: [], motivo: null };
  return {
    transferir: true,
    regraIds: ["transferencia.baixa-confianca"],
    motivo: "Decisão sem segurança suficiente para atendimento automático.",
  };
}
