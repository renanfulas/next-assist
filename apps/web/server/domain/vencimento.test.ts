import { describe, expect, it } from "vitest";
import {
  avaliarPrazoChamado,
  avaliarVencimento,
  compromissoAntecedePrazo,
  preverAtendimento,
} from "./vencimento";
import { descreverRegra } from "./regras";

const calendario = { feriados: [] };
const sexta = new Date("2026-11-27T20:50:00.000Z"); // 17h50 em São Paulo
const segunda = new Date("2026-11-30T14:50:00.000Z"); // 11h50 em São Paulo

describe("vencimento de chamado", () => {
  it("preserva o prazo original e não o reinicia por atualização interna", () => {
    const original = new Date("2026-11-27T20:00:00.000Z");
    const situacao = avaliarPrazoChamado({
      prioridade: "alta",
      abertoEm: sexta,
      prazoOriginalEm: original,
      primeiraRespostaEm: null,
      ultimaAtualizacaoEm: segunda,
      agora: segunda,
      calendario,
    });
    expect(situacao).toMatchObject({
      prazoOriginalEm: original,
      prazoAtualEm: original,
      basePrazoAtualEm: sexta,
      vencido: true,
      prazoOriginalVencido: true,
      regraIds: ["transferencia.vencido"],
    });
    expect(descreverRegra("transferencia.vencido").texto).toContain("prazo original");
  });

  it("conta a janela seguinte da última atualização aplicável após a primeira resposta", () => {
    const situacao = avaliarPrazoChamado({
      prioridade: "alta",
      abertoEm: new Date("2026-11-26T11:00:00.000Z"),
      prazoOriginalEm: new Date("2026-11-26T15:00:00.000Z"),
      primeiraRespostaEm: new Date("2026-11-26T14:00:00.000Z"),
      ultimaAtualizacaoEm: sexta,
      agora: new Date("2026-11-28T12:00:00.000Z"),
      calendario,
    });
    expect(situacao.prazoOriginalEm.toISOString()).toBe("2026-11-26T15:00:00.000Z");
    expect(situacao.prazoAtualEm).toEqual(segunda);
    expect(situacao.prazoOriginalVencido).toBe(true);
    expect(situacao.vencido).toBe(false);
  });

  it("calcula prazo original ausente com a prioridade e o calendário injetado", () => {
    const situacao = avaliarPrazoChamado({
      prioridade: "alta",
      abertoEm: sexta,
      prazoOriginalEm: null,
      primeiraRespostaEm: null,
      ultimaAtualizacaoEm: null,
      agora: new Date("2026-11-28T12:00:00.000Z"),
      calendario,
    });
    expect(situacao.prazoOriginalEm).toEqual(segunda);
    expect(situacao.vencido).toBe(false);
  });

  it("inicia a previsão na transferência de sexta às 17h50 e pula fim de semana e feriado", () => {
    expect(preverAtendimento({ prioridade: "alta", transferidoEm: sexta, calendario })).toEqual(
      segunda,
    );
    expect(
      preverAtendimento({
        prioridade: "alta",
        transferidoEm: sexta,
        calendario: { feriados: ["2026-11-30"] },
      }),
    ).toEqual(new Date("2026-12-01T14:50:00.000Z"));
  });

  it("usa plantão contínuo para Crítica e não estima sem prioridade", () => {
    expect(preverAtendimento({ prioridade: "critica", transferidoEm: sexta, calendario })).toEqual(
      new Date("2026-11-27T21:50:00.000Z"),
    );
    expect(preverAtendimento({ prioridade: null, transferidoEm: sexta, calendario })).toBeNull();
  });

  it("oferece atendimento se o compromisso antecede o prazo", () => {
    expect(compromissoAntecedePrazo(new Date("2026-11-30T14:00:00.000Z"), segunda)).toBe(true);
    expect(compromissoAntecedePrazo(segunda, segunda)).toBe(false);
    expect(descreverRegra("transferencia.compromisso").texto).toContain(
      "oferecer atendimento humano",
    );
  });

  it("integra o contrato do legado sem recalcular vencimento a partir de atualizadoEm", () => {
    const situacao = avaliarVencimento({
      chamado: {
        prioridade: "alta",
        status: "aberto",
        abertoEm: "2026-11-20T12:00:00.000Z",
        atualizadoEm: "2026-11-30T12:00:00.000Z",
        prazoRespostaEm: "2026-11-27T20:00:00.000Z",
      },
      agora: segunda,
      calendario,
    });
    expect(situacao.vencido).toBe(true);
    expect(situacao.prazoOriginalEm.toISOString()).toBe("2026-11-27T20:00:00.000Z");
    expect(situacao.explicacao).toContain("venceu");
    expect(situacao.explicacao).not.toMatch(/encaminh|transfer/i);
    expect(situacao.regraIds).toEqual(["transferencia.vencido"]);
  });

  it("não transfere chamado resolvido mesmo com prazo original passado", () => {
    const situacao = avaliarVencimento({
      chamado: {
        prioridade: "alta",
        status: "resolvido",
        abertoEm: "2026-11-20T12:00:00.000Z",
        atualizadoEm: "2026-11-30T12:00:00.000Z",
        prazoRespostaEm: "2026-11-27T20:00:00.000Z",
      },
      agora: segunda,
      calendario,
    });
    expect(situacao.vencido).toBe(false);
    expect(situacao.prazoOriginalVencido).toBe(true);
    expect(situacao.regraIds).toEqual([]);
    expect(situacao.explicacao).toContain("foi resolvido");
  });
});
