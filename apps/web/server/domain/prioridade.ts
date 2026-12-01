import type { RegraId } from "./regras";

export type Impacto = "pessoa" | "equipe" | "empresa";
export type Urgencia = "parado" | "compromisso_hoje" | "com_alternativa" | "sem_urgencia";
export type Prioridade = "critica" | "alta" | "media" | "baixa";

export type Classificacao = {
  prioridade: Prioridade;
  regraId: RegraId;
  motivo: string;
};

export function classificarPrioridade(impacto: Impacto, urgencia: Urgencia): Classificacao {
  if (urgencia === "parado" && impacto !== "pessoa") {
    return {
      prioridade: "critica",
      regraId: "prioridade.critica",
      motivo: `Trabalho parado para ${impacto === "equipe" ? "uma equipe" : "a empresa"}.`,
    };
  }
  if (urgencia === "parado" || urgencia === "compromisso_hoje") {
    return {
      prioridade: "alta",
      regraId: "prioridade.alta",
      motivo:
        urgencia === "parado"
          ? "Uma pessoa não consegue trabalhar."
          : "Há compromisso no mesmo dia.",
    };
  }
  if (urgencia === "com_alternativa") {
    return {
      prioridade: "media",
      regraId: "prioridade.media",
      motivo: "Há uma alternativa enquanto o problema é resolvido.",
    };
  }
  return {
    prioridade: "baixa",
    regraId: "prioridade.baixa",
    motivo: "Pedido ou melhoria sem urgência informada.",
  };
}
