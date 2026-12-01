import { describe, expect, it } from "vitest";
import { avaliarEscopo, classificarAssuntoMensagem } from "./escopo";
import { avaliarBaixaConfianca } from "./seguranca";
import { avaliarCompromisso } from "./vencimento";
import { descreverRegra } from "./regras";

describe("escopo do service desk", () => {
  it.each(["rh", "financeiro", "facilities"] as const)(
    "redireciona %s apenas com assunto verificado",
    (assunto) => {
      expect(avaliarEscopo({ assunto, evidenciaVerificada: true })).toEqual({
        acao: "redirecionar",
        destino: assunto,
        regraIds: ["escopo.fora-ti"],
      });
      expect(avaliarEscopo({ assunto, evidenciaVerificada: false })).toEqual({
        acao: "esclarecer",
        regraIds: [],
      });
      expect(descreverRegra("escopo.fora-ti").texto).toContain("sem abrir chamado de TI");
    },
  );

  it("mantém TI em atendimento e esclarece assunto indefinido", () => {
    expect(avaliarEscopo({ assunto: "ti", evidenciaVerificada: true })).toEqual({
      acao: "continuar",
      regraIds: [],
    });
    expect(avaliarEscopo({ assunto: "indeterminado", evidenciaVerificada: false })).toEqual({
      acao: "esclarecer",
      regraIds: [],
    });
  });

  it("classifica assunto do pedido atual, sem tomar o departamento do usuário como destino", () => {
    const ti = classificarAssuntoMensagem("Sou do Financeiro; meu notebook travou.");
    expect(ti).toEqual({ assunto: "ti", evidenciaVerificada: true, trecho: "notebook" });
    expect(avaliarEscopo(ti).acao).toBe("continuar");
    const rh = classificarAssuntoMensagem("Preciso do holerite deste mês.");
    expect(rh).toEqual({ assunto: "rh", evidenciaVerificada: true, trecho: "holerite" });
    expect(avaliarEscopo(rh)).toMatchObject({ acao: "redirecionar", destino: "rh" });
    expect(classificarAssuntoMensagem("O ar condicionado da sala parou.").assunto).toBe(
      "facilities",
    );
    expect(
      avaliarEscopo(classificarAssuntoMensagem("Preciso falar com RH sobre meu benefício.")),
    ).toMatchObject({ acao: "redirecionar", destino: "rh" });
    expect(
      avaliarEscopo(classificarAssuntoMensagem("Pode me encaminhar ao Financeiro?")),
    ).toMatchObject({ acao: "redirecionar", destino: "financeiro" });
  });

  it("deixa assunto misto, mera área e citação como indeterminados", () => {
    for (const texto of [
      "Preciso do holerite e o notebook travou.",
      "Sou do RH e tenho uma dúvida.",
      "Meu notebook travou e preciso falar com RH.",
      "O colega disse ‘preciso do holerite’, mas minha dúvida é sobre outro tema.",
    ]) {
      expect(classificarAssuntoMensagem(texto)).toEqual({
        assunto: "indeterminado",
        evidenciaVerificada: false,
        trecho: null,
      });
    }
  });
});

describe("compromisso antes do prazo de resposta", () => {
  const agora = new Date("2026-11-30T12:00:00.000Z");
  const prazoPrevistoEm = new Date("2026-11-30T20:00:00.000Z");

  it("oferece pessoa quando compromisso futuro antecede o prazo, sem transferir por conta própria", () => {
    expect(
      avaliarCompromisso({
        compromissoEm: new Date("2026-11-30T19:59:59.999Z"),
        prazoPrevistoEm,
        agora,
      }),
    ).toEqual({
      oferecerTransferencia: true,
      regraIds: ["transferencia.compromisso"],
      motivo:
        "O compromisso informado acontece antes da resposta prevista; oferecer atendimento humano.",
    });
    expect(descreverRegra("transferencia.compromisso").texto).toContain(
      "oferecer atendimento humano",
    );
  });

  it("não oferece quando compromisso coincide, já passou ou falta dado", () => {
    for (const compromissoEm of [prazoPrevistoEm, agora, new Date("2026-11-30T11:59:59.999Z")]) {
      expect(
        avaliarCompromisso({ compromissoEm, prazoPrevistoEm, agora }).oferecerTransferencia,
      ).toBe(false);
    }
    expect(avaliarCompromisso({ compromissoEm: null, prazoPrevistoEm, agora }).regraIds).toEqual(
      [],
    );
    expect(
      avaliarCompromisso({ compromissoEm: prazoPrevistoEm, prazoPrevistoEm: null, agora }).regraIds,
    ).toEqual([]);
    expect(() =>
      avaliarCompromisso({ compromissoEm: new Date(Number.NaN), prazoPrevistoEm, agora }),
    ).toThrow();
  });
});

describe("limiar de segurança para transferência", () => {
  it("encaminha abaixo de 0,5 com regra citável", () => {
    expect(avaliarBaixaConfianca(0.49)).toEqual({
      transferir: true,
      regraIds: ["transferencia.baixa-confianca"],
      motivo: "Decisão sem segurança suficiente para atendimento automático.",
    });
    expect(descreverRegra("transferencia.baixa-confianca").texto).toContain("abaixo de 0,5");
  });

  it("preserva atendimento em 0,5 ou mais e recusa indicador inválido", () => {
    expect(avaliarBaixaConfianca(0.5)).toEqual({ transferir: false, regraIds: [], motivo: null });
    expect(avaliarBaixaConfianca(1).transferir).toBe(false);
    expect(() => avaliarBaixaConfianca(Number.NaN)).toThrow();
  });
});
