import { describe, expect, it } from "vitest";
import { calcularPrazo, estaNoExpediente, type CalendarioUtil } from "./calendario";
import type { Prioridade } from "./prioridade";
import { POLITICA } from "./regras";

const MINUTO = 60_000;
const HORA = 60 * MINUTO;

/** Algoritmo anterior, minuto a minuto: referência para provar que os blocos dão o mesmo prazo. */
function prazoMinutoAMinuto(prioridade: Prioridade, inicio: Date, calendario: CalendarioUtil) {
  const prazo = POLITICA.prazoResposta[prioridade];
  const { abreHora, fechaHora } = POLITICA.expediente;
  if (prazo.unidade === "horas_corridas")
    return new Date(inicio.getTime() + prazo.quantidade * HORA);
  let faltam =
    prazo.unidade === "dias_uteis"
      ? prazo.quantidade * (fechaHora - abreHora) * HORA
      : prazo.quantidade * HORA;
  let instante = inicio.getTime();
  while (faltam > 0) {
    const proximoMinuto = (Math.floor(instante / MINUTO) + 1) * MINUTO;
    if (estaNoExpediente(new Date(instante), calendario)) {
      const usado = Math.min(faltam, proximoMinuto - instante);
      faltam -= usado;
      instante += usado;
    } else {
      instante = proximoMinuto;
    }
  }
  return new Date(instante);
}

const feriados: CalendarioUtil = { feriados: ["2026-11-20", "2026-12-25", "2027-01-01"] };

describe("prazo útil por blocos", () => {
  it("dá o mesmo prazo que o cálculo minuto a minuto em instantes variados", () => {
    // Gerador determinístico: cobre madrugada, expediente, fechamento, fins de semana e feriados.
    let semente = 20261201;
    const aleatorio = () => {
      semente = (semente * 1103515245 + 12345) % 2 ** 31;
      return semente / 2 ** 31;
    };
    const base = new Date("2026-11-16T03:00:00Z").getTime();
    for (let i = 0; i < 60; i += 1) {
      const inicio = new Date(base + Math.floor(aleatorio() * 50 * 24 * 60) * MINUTO + 17_500);
      for (const prioridade of ["alta", "media", "baixa"] as const) {
        expect(calcularPrazo(prioridade, inicio, feriados).venceEm.toISOString()).toBe(
          prazoMinutoAMinuto(prioridade, inicio, feriados).toISOString(),
        );
      }
    }
    // A referência minuto a minuto é lenta de propósito; o algoritmo novo não.
  }, 30_000);

  it("mantém as bordas de sexta 17h50, sábado e feriado", () => {
    const sexta1750 = new Date("2026-11-27T20:50:00Z");
    expect(calcularPrazo("alta", sexta1750, { feriados: [] }).venceEm.toISOString()).toBe(
      "2026-11-30T14:50:00.000Z",
    );
    const sabado = new Date("2026-11-28T15:00:00Z");
    expect(calcularPrazo("alta", sabado, { feriados: [] }).venceEm.toISOString()).toBe(
      "2026-11-30T15:00:00.000Z",
    );
    const vesperaDeFeriado = new Date("2026-11-19T20:00:00Z");
    expect(calcularPrazo("alta", vesperaDeFeriado, feriados).venceEm.toISOString()).toBe(
      "2026-11-23T14:00:00.000Z",
    );
  });

  it("calcula milhares de prazos de 5 dias úteis rapidamente", () => {
    const inicio = new Date("2026-11-27T20:50:00Z");
    const comeco = performance.now();
    for (let i = 0; i < 2_000; i += 1) {
      calcularPrazo("baixa", new Date(inicio.getTime() + i * 7 * MINUTO), feriados);
    }
    // O cálculo minuto a minuto levava segundos para isto; por blocos leva poucos milissegundos.
    expect(performance.now() - comeco).toBeLessThan(1_500);
  });
});
