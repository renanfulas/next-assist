import type { Prioridade } from "./prioridade";
import { POLITICA, type PrazoResposta, type RegraId } from "./regras";

export const FUSO_ATENDIMENTO = POLITICA.expediente.fuso;
const { abreHora, fechaHora } = POLITICA.expediente;
const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const formatador = new Intl.DateTimeFormat("en-US", {
  timeZone: FUSO_ATENDIMENTO,
  weekday: "short",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export type CalendarioUtil = { feriados: readonly string[] };
export type Prazo = { venceEm: Date; regraIds: RegraId[] };

function partesLocais(instante: Date): { data: string; diaSemana: string; minutoDia: number } {
  const parts = Object.fromEntries(
    formatador.formatToParts(instante).map((item) => [item.type, item.value]),
  );
  const year = parts.year;
  const month = parts.month;
  const day = parts.day;
  const weekday = parts.weekday;
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  if (!year || !month || !day || !weekday || !Number.isInteger(hour) || !Number.isInteger(minute)) {
    throw new Error("Não foi possível interpretar a data no calendário de atendimento.");
  }
  return { data: `${year}-${month}-${day}`, diaSemana: weekday, minutoDia: hour * 60 + minute };
}

export function estaNoExpediente(instante: Date, calendario: CalendarioUtil): boolean {
  if (!Number.isFinite(instante.getTime())) throw new Error("Instante inválido.");
  const local = partesLocais(instante);
  return (
    ehDiaUtil(local, calendario) &&
    local.minutoDia >= abreHora * 60 &&
    local.minutoDia < fechaHora * 60
  );
}

function ehDiaUtil(
  local: { data: string; diaSemana: string },
  calendario: CalendarioUtil,
): boolean {
  return (
    local.diaSemana !== "Sat" &&
    local.diaSemana !== "Sun" &&
    !calendario.feriados.includes(local.data)
  );
}

/** Duração do prazo em milissegundos de expediente (ou corridos, para horas corridas). */
function duracaoPrazo(prazo: PrazoResposta): number {
  if (prazo.unidade === "dias_uteis") return prazo.quantidade * (fechaHora - abreHora) * HORA;
  return prazo.quantidade * HORA;
}

export function calcularPrazo(
  prioridade: Prioridade,
  inicio: Date,
  calendario: CalendarioUtil,
): Prazo {
  if (!Number.isFinite(inicio.getTime())) throw new Error("Instante inválido.");
  const prazo = POLITICA.prazoResposta[prioridade];
  if (prazo.unidade === "horas_corridas") {
    return {
      venceEm: new Date(inicio.getTime() + duracaoPrazo(prazo)),
      regraIds: [`prioridade.${prioridade}`, "prazo.plantao"],
    };
  }
  let faltam = duracaoPrazo(prazo);
  let instante = inicio.getTime();
  const limite = instante + 366 * 24 * HORA;
  // Avança por blocos: consome o expediente até o fechamento e salta direto para a próxima
  // abertura. Fim de semana e feriado caem no salto seguinte, um dia por vez.
  while (faltam > 0) {
    if (instante >= limite) {
      throw new Error("Calendário sem expediente suficiente para calcular o prazo.");
    }
    const local = partesLocais(new Date(instante));
    const inicioDoMinuto = instante - (instante % MINUTO);
    const diaUtil = ehDiaUtil(local, calendario);
    if (diaUtil && local.minutoDia >= abreHora * 60 && local.minutoDia < fechaHora * 60) {
      const fechamento = inicioDoMinuto + (fechaHora * 60 - local.minutoDia) * MINUTO;
      const usado = Math.min(faltam, fechamento - instante);
      faltam -= usado;
      instante += usado;
    } else if (diaUtil && local.minutoDia < abreHora * 60) {
      instante = inicioDoMinuto + (abreHora * 60 - local.minutoDia) * MINUTO;
    } else {
      instante = inicioDoMinuto + (24 * 60 - local.minutoDia + abreHora * 60) * MINUTO;
    }
  }
  return {
    venceEm: new Date(instante),
    regraIds: [`prioridade.${prioridade}`, "prazo.expediente"],
  };
}
