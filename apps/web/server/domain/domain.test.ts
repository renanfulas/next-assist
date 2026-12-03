import { describe, expect, it } from "vitest";
import type { CamposRascunho } from "@nexo/shared";
import { calcularPrazo, estaNoExpediente } from "./calendario";
import { avaliarDuplicidade, type ChamadoCandidato } from "./duplicidade";
import { classificarPrioridade } from "./prioridade";
import { validarRascunho } from "./rascunho";
import { descreverRegra, REGRAS } from "./regras";

const calendario = { feriados: [] };
const agora = new Date("2026-11-30T12:00:00.000Z");
const chamado: ChamadoCandidato = {
  numero: "INC-42",
  donoId: "bruno",
  titulo: "VPN erro 809",
  categoria: "Rede e VPN",
  status: "aberto",
  resolvidoEm: null,
};

describe("regras citáveis e prioridade", () => {
  it("toda regra tem nome e texto para o Registro de Decisão", () => {
    for (const id of Object.keys(REGRAS) as (keyof typeof REGRAS)[]) {
      expect(descreverRegra(id)).toMatchObject({
        id,
        nome: expect.any(String),
        texto: expect.any(String),
      });
      expect(REGRAS[id].texto.length).toBeGreaterThan(20);
    }
  });

  it.each([
    ["equipe", "parado", "critica", "prioridade.critica"],
    ["empresa", "parado", "critica", "prioridade.critica"],
    ["pessoa", "parado", "alta", "prioridade.alta"],
    ["pessoa", "compromisso_hoje", "alta", "prioridade.alta"],
    ["equipe", "com_alternativa", "media", "prioridade.media"],
    ["pessoa", "sem_urgencia", "baixa", "prioridade.baixa"],
  ] as const)("classifica %s/%s como %s", (impacto, urgencia, prioridade, regraId) => {
    expect(classificarPrioridade(impacto, urgencia)).toMatchObject({ prioridade, regraId });
  });
});

describe("calendário útil", () => {
  it("conta hora crítica durante a noite e no sábado", () => {
    expect(
      calcularPrazo("critica", new Date("2026-11-27T22:30:00.000Z"), calendario),
    ).toMatchObject({
      venceEm: new Date("2026-11-27T23:30:00.000Z"),
      regraIds: ["prioridade.critica", "prazo.plantao"],
    });
  });

  it("sexta às 17h50 em São Paulo vence segunda às 11h50 para Alta", () => {
    const prazo = calcularPrazo("alta", new Date("2026-11-27T20:50:00.000Z"), calendario);
    expect(prazo.venceEm.toISOString()).toBe("2026-11-30T14:50:00.000Z");
    expect(prazo.regraIds).toContain("prazo.expediente");
  });

  it("preserva segundos na fronteira do expediente", () => {
    const prazo = calcularPrazo("alta", new Date("2026-11-27T20:59:30.000Z"), calendario);
    expect(prazo.venceEm.toISOString()).toBe("2026-11-30T14:59:30.000Z");
  });

  it("pula feriado e fim de semana, contando 3 e 5 dias úteis", () => {
    const comFeriado = { feriados: ["2026-11-30"] };
    const inicio = new Date("2026-11-27T11:00:00.000Z"); // sexta, 8h local
    expect(calcularPrazo("media", inicio, comFeriado).venceEm.toISOString()).toBe(
      "2026-12-02T21:00:00.000Z",
    );
    expect(calcularPrazo("baixa", inicio, comFeriado).venceEm.toISOString()).toBe(
      "2026-12-04T21:00:00.000Z",
    );
    expect(estaNoExpediente(new Date("2026-11-30T14:00:00.000Z"), comFeriado)).toBe(false);
  });
});

describe("campos obrigatórios", () => {
  it("não libera rascunho incompleto ou prioridade não calculada", () => {
    expect(validarRascunho({ titulo: "VPN erro 809", tipo: "INC" }, null)).toEqual({
      pronto: false,
      faltando: expect.arrayContaining(["descricao", "categoria", "prioridade", "afetados"]),
      regraIds: ["abertura.obrigatorios"],
    });
  });

  it("libera os seis campos, removendo dados fora do contrato", () => {
    const resultado = validarRascunho(
      {
        titulo: " VPN erro 809 ",
        descricao: "Não conecta",
        tipo: "INC",
        categoria: "Rede e VPN",
        afetados: "pessoa",
        donoId: "injetado",
        // simula um campo injetado fora do contrato
      } as unknown as CamposRascunho,
      "alta",
    );
    expect(resultado).toMatchObject({
      pronto: true,
      chamado: { titulo: "VPN erro 809", prioridade: "alta" },
    });
    if (resultado.pronto) expect(resultado.chamado).not.toHaveProperty("donoId");
  });
});

describe("duplicidade e isolamento", () => {
  const base = { donoId: "bruno", titulo: "VPN erro 809", categoria: "Rede e VPN" as const, agora };

  it("atualiza o mesmo problema aberto com título normalizado", () => {
    expect(avaliarDuplicidade({ ...base, titulo: " vpn ERRO-809 ", chamados: [chamado] })).toEqual({
      acao: "atualizar",
      numeroChamado: "INC-42",
      regraIds: ["privacidade.dono", "duplicidade.aberto"],
    });
  });

  it("pede esclarecimento para candidato possível e nunca exibe outro dono", () => {
    const outro = { ...chamado, numero: "INC-99", donoId: "ana" };
    const possivel = { ...chamado, numero: "INC-50", titulo: "VPN cai ao entrar" };
    expect(avaliarDuplicidade({ ...base, chamados: [outro, possivel] })).toEqual({
      acao: "esclarecer",
      numerosPossiveis: ["INC-50"],
      regraIds: ["privacidade.dono", "duplicidade.ambigua"],
    });
    expect(avaliarDuplicidade({ ...base, chamados: [outro], numeroSelecionado: "INC-99" })).toEqual(
      {
        acao: "esclarecer",
        numerosPossiveis: [],
        regraIds: ["privacidade.dono", "duplicidade.ambigua"],
      },
    );
  });

  it("permite criação após confirmação de outro problema, sem ultrapassar correspondência exata", () => {
    const possivel = { ...chamado, titulo: "VPN cai ao entrar" };
    expect(
      avaliarDuplicidade({ ...base, chamados: [possivel], outroProblemaConfirmado: true }).acao,
    ).toBe("criar");
    expect(
      avaliarDuplicidade({ ...base, chamados: [chamado], outroProblemaConfirmado: true }).acao,
    ).toBe("atualizar");
  });

  it("reabre o mesmo problema resolvido no sétimo dia, mas não depois", () => {
    const resolvido = {
      ...chamado,
      status: "resolvido" as const,
      resolvidoEm: "2026-11-23T12:00:00.000Z",
    };
    expect(avaliarDuplicidade({ ...base, chamados: [resolvido] })).toEqual({
      acao: "reabrir",
      numeroChamado: "INC-42",
      regraIds: ["privacidade.dono", "reabertura.7-dias"],
    });
    expect(
      avaliarDuplicidade({
        ...base,
        chamados: [resolvido],
        agora: new Date("2026-11-30T12:00:00.001Z"),
      }),
    ).toEqual({
      acao: "criar",
      regraIds: ["privacidade.dono", "reabertura.fora-janela"],
    });
    expect(
      avaliarDuplicidade({
        ...base,
        chamados: [resolvido],
        numeroSelecionado: "INC-42",
        agora: new Date("2026-11-30T12:00:00.001Z"),
      }),
    ).toEqual({
      acao: "criar",
      regraIds: ["privacidade.dono", "reabertura.fora-janela"],
    });
    expect(descreverRegra("reabertura.fora-janela").texto).toContain("novo rascunho e confirmação");
  });

  it("não cita reabertura fora da janela para outro dono ou outro problema", () => {
    const antigo = {
      ...chamado,
      status: "resolvido" as const,
      resolvidoEm: "2026-11-20T12:00:00.000Z",
    };
    expect(avaliarDuplicidade({ ...base, chamados: [{ ...antigo, donoId: "ana" }] })).toEqual({
      acao: "criar",
      regraIds: ["privacidade.dono"],
    });
    expect(
      avaliarDuplicidade({ ...base, chamados: [{ ...antigo, titulo: "Notebook lento" }] }),
    ).toEqual({ acao: "criar", regraIds: ["privacidade.dono"] });
  });

  it("não cria duplicata ao selecionar resolvido antigo se outro chamado candidato está aberto", () => {
    const antigo = {
      ...chamado,
      numero: "INC-1",
      status: "resolvido" as const,
      resolvidoEm: "2026-11-20T12:00:00.000Z",
    };
    const aberto = { ...chamado, numero: "INC-2" };
    expect(
      avaliarDuplicidade({ ...base, chamados: [antigo, aberto], numeroSelecionado: "INC-1" }),
    ).toEqual({
      acao: "esclarecer",
      numerosPossiveis: ["INC-2"],
      regraIds: ["privacidade.dono", "duplicidade.ambigua"],
    });
  });
});
