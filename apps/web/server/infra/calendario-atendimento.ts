import { z } from "zod";
import type { CalendarioUtil } from "../domain/calendario";

const feriadoSchema = z.string().refine((valor) => {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!partes) return false;
  const data = new Date(0);
  data.setUTCHours(0, 0, 0, 0);
  data.setUTCFullYear(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3]));
  return data.toISOString().slice(0, 10) === valor;
}, "Use uma data válida no formato YYYY-MM-DD.");

const feriadosSchema = z.array(feriadoSchema).superRefine((feriados, contexto) => {
  if (new Set(feriados).size !== feriados.length) {
    contexto.addIssue({ code: "custom", message: "Não repita datas de feriado." });
  }
});

/** Lê feriados como datas locais da política, mantendo o domínio livre de ambiente e rede. */
export function parsearFeriadosAtendimento(valor: string | undefined): string[] {
  if (!valor?.trim()) return [];
  const resultado = feriadosSchema.safeParse(valor.split(",").map((data) => data.trim()));
  if (!resultado.success) {
    throw new Error(
      "FERIADOS_ATENDIMENTO deve conter datas válidas em YYYY-MM-DD, separadas por vírgula.",
    );
  }
  return [...resultado.data].sort();
}

export function lerCalendarioAtendimento(): CalendarioUtil {
  return { feriados: parsearFeriadosAtendimento(process.env.FERIADOS_ATENDIMENTO) };
}
