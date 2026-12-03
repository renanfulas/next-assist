import { describe, expect, it } from "vitest";
import { avaliarSeguranca } from "./seguranca";
import { contrafactuaisPrioridade } from "./contrafactuais";

const segurancaBase = {
  confiancaModelo: 0.92,
  extracao: {
    verificados: [{ campo: "problema", mensagemId: "m1", trecho: "VPN não conecta" }],
    rejeitados: [],
  },
  camposObrigatoriosFaltando: [] as string[],
  candidatosAmbiguos: 0,
  propostaCorrigida: false,
  decisaoRejeitada: false,
};

describe("segurança heurística explicável", () => {
  it("mostra a autoavaliação e desconta campo obrigatório uma só vez", () => {
    const resultado = avaliarSeguranca({
      ...segurancaBase,
      camposObrigatoriosFaltando: ["afetados", "afetados"],
    });
    expect(resultado.valor).toBe(0.86);
    expect(resultado.componentes).toEqual([
      { rotulo: "Autoavaliação do modelo (não calibrada)", delta: 0.92 },
      { rotulo: "1 dado(s) com origem verificada; isso não comprova o sentido", delta: 0 },
      { rotulo: "Campos obrigatórios pendentes: afetados", delta: -0.06 },
    ]);
  });

  it("não aumenta o valor só porque o trecho tem origem verificada", () => {
    expect(avaliarSeguranca(segurancaBase).valor).toBe(0.92);
    expect(avaliarSeguranca({ ...segurancaBase, extracao: null }).valor).toBe(0.92);
  });

  it("desconta evidência rejeitada, ambiguidade, correção e rejeição sem sair de 0..1", () => {
    const resultado = avaliarSeguranca({
      ...segurancaBase,
      confiancaModelo: 0.45,
      extracao: {
        verificados: [],
        rejeitados: [
          { campo: "impacto", motivo: "sem_evidencia" },
          { campo: "urgencia", motivo: "trecho_inexistente" },
        ],
      },
      candidatosAmbiguos: 1,
      propostaCorrigida: true,
      decisaoRejeitada: true,
    });
    expect(resultado.valor).toBe(0);
    expect(resultado.componentes.map((parte) => parte.delta)).toEqual([
      0.45, -0.24, -0.15, -0.12, -0.2,
    ]);
  });

  it("recusa autoavaliação e contagem inválidas", () => {
    expect(() => avaliarSeguranca({ ...segurancaBase, confiancaModelo: Number.NaN })).toThrow();
    expect(() => avaliarSeguranca({ ...segurancaBase, candidatosAmbiguos: -1 })).toThrow();
  });
});

describe("contrafactuais da matriz de prioridade", () => {
  const inicio = new Date("2026-11-27T20:50:00.000Z"); // sexta, 17h50 em São Paulo

  it("mostra a mudança de uma pessoa para equipe parada com prazo contínuo", () => {
    const resultado = contrafactuaisPrioridade({
      impacto: "pessoa",
      urgencia: "parado",
      inicio,
      calendario: { feriados: [] },
    });
    expect(resultado).toContainEqual({
      se: "Se uma equipe inteira fosse afetada",
      entao: "Prioridade crítica; primeira resposta até 27/11/2026, 18:50.",
    });
    expect(resultado).toHaveLength(2);
  });

  it("usa o calendário e feriado injetados no prazo alternativo", () => {
    const resultado = contrafactuaisPrioridade({
      impacto: "pessoa",
      urgencia: "parado",
      inicio,
      calendario: { feriados: ["2026-11-30"] },
    });
    expect(resultado.find((item) => item.se.includes("alternativa"))?.entao).toBe(
      "Prioridade média; primeira resposta até 03/12/2026, 17:50.",
    );
  });

  it("não inventa cenários sem impacto, urgência ou mudança de classe", () => {
    expect(
      contrafactuaisPrioridade({
        impacto: null,
        urgencia: "parado",
        inicio,
        calendario: { feriados: [] },
      }),
    ).toEqual([]);
    const resultado = contrafactuaisPrioridade({
      impacto: "equipe",
      urgencia: "compromisso_hoje",
      inicio,
      calendario: { feriados: [] },
    });
    expect(resultado).toHaveLength(1);
    expect(resultado[0]?.entao).toContain("Prioridade média");
  });
});
