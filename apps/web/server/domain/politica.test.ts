import { afterEach, describe, expect, it, vi } from "vitest";
import { calcularPrazo } from "./calendario";
import { POLITICA, REGRAS, descreverPrazo } from "./regras";
import { avaliarBaixaConfianca } from "./seguranca";

const segunda10h = new Date("2026-11-30T13:00:00Z");

describe("política única do atendimento", () => {
  afterEach(() => {
    vi.doUnmock("./regras");
    vi.resetModules();
  });

  it("monta o texto de cada regra com os números da política", () => {
    expect(REGRAS["prioridade.critica"].texto).toContain("1 hora corrida");
    expect(REGRAS["prioridade.alta"].texto).toContain(descreverPrazo(POLITICA.prazoResposta.alta));
    expect(REGRAS["prioridade.media"].texto).toContain("3 dias úteis");
    expect(REGRAS["prioridade.baixa"].texto).toContain("5 dias úteis");
    expect(REGRAS["prazo.expediente"].texto).toContain("das 8h às 18h, no fuso America/Sao_Paulo");
    expect(REGRAS["reabertura.7-dias"].texto).toContain("até 7 dias");
    expect(REGRAS["transferencia.baixa-confianca"].texto).toContain("abaixo de 0,5");
  });

  it("descreve prazos no singular e no plural", () => {
    expect(descreverPrazo({ quantidade: 1, unidade: "horas_uteis" })).toBe("1 hora útil");
    expect(descreverPrazo({ quantidade: 2, unidade: "horas_uteis" })).toBe("2 horas úteis");
    expect(descreverPrazo({ quantidade: 1, unidade: "dias_uteis" })).toBe("1 dia útil");
    expect(descreverPrazo({ quantidade: 2, unidade: "horas_corridas" })).toBe("2 horas corridas");
  });

  it("aplica o prazo e o limiar lidos da política", () => {
    expect(calcularPrazo("alta", segunda10h, { feriados: [] }).venceEm.toISOString()).toBe(
      "2026-11-30T17:00:00.000Z",
    );
    expect(avaliarBaixaConfianca(POLITICA.limiarSeguranca).transferir).toBe(false);
    expect(avaliarBaixaConfianca(POLITICA.limiarSeguranca - 0.01).transferir).toBe(true);
  });

  it("muda prazo e texto trocando um único número: Alta passa a 2 horas", async () => {
    vi.resetModules();
    vi.doMock("./regras", async (importOriginal) => {
      const original = await importOriginal<typeof import("./regras")>();
      return {
        ...original,
        POLITICA: {
          ...original.POLITICA,
          prazoResposta: {
            ...original.POLITICA.prazoResposta,
            alta: { quantidade: 2, unidade: "horas_uteis" },
          },
        },
      };
    });
    const calendario = await import("./calendario");
    const prazo = calendario.calcularPrazo("alta", segunda10h, { feriados: [] });
    expect(prazo.venceEm.toISOString()).toBe("2026-11-30T15:00:00.000Z");
  });
});
