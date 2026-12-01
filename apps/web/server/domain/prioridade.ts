import type { AfetadosSchema, PrioridadeSchema, UrgenciaSchema } from "@nexo/shared";
import type { z } from "zod";
import type { RegraId } from "./regras";

// Os valores vêm do contrato compartilhado; aqui só ganham os nomes do domínio.
export type Impacto = z.infer<typeof AfetadosSchema>;
export type Urgencia = z.infer<typeof UrgenciaSchema>;
export type Prioridade = z.infer<typeof PrioridadeSchema>;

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
