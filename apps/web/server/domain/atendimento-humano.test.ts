import { describe, expect, it } from "vitest";
import type { EstadoConversa } from "@nexo/shared";
import { planejarTransferencia, transicionarAtendimento } from "./atendimento-humano";

const fila: EstadoConversa = {
  conversaId: "conversa-ana",
  funcionarioId: "ana",
  analistaResponsavel: null,
  estado: "aguardando_analista",
  versao: 5,
  rascunho: null,
};

describe("planejamento do atendimento humano", () => {
  it("encaminha pedido explícito sem chamado para N1 e sem sincronização", () => {
    expect(
      planejarTransferencia({
        regraIds: ["transferencia.pedido-explicito"],
        prioridade: null,
        numeroChamado: null,
      }),
    ).toEqual({
      nivel: "N1",
      motivo: "Pedido de atendimento humano",
      numeroChamado: null,
      sincronizarChamado: false,
    });
  });

  it("envia vencido e prioridade Crítica a N2 com vínculo quando houver", () => {
    expect(
      planejarTransferencia({
        regraIds: ["transferencia.vencido"],
        prioridade: "media",
        numeroChamado: "INC-1",
      }),
    ).toMatchObject({ nivel: "N2", sincronizarChamado: true });
    expect(
      planejarTransferencia({
        regraIds: ["transferencia.pedido-explicito"],
        prioridade: "critica",
        numeroChamado: "INC-2",
      }),
    ).toMatchObject({ nivel: "N2", motivo: "Prioridade crítica" });
  });

  it("explica baixa confiança e compromisso, mantendo N1 sem Crítica ou vencimento", () => {
    expect(
      planejarTransferencia({
        regraIds: ["transferencia.baixa-confianca"],
        prioridade: "media",
        numeroChamado: null,
      }),
    ).toEqual({
      nivel: "N1",
      motivo: "Decisão sem segurança suficiente",
      numeroChamado: null,
      sincronizarChamado: false,
    });
    expect(
      planejarTransferencia({
        regraIds: ["transferencia.compromisso"],
        prioridade: "alta",
        numeroChamado: "INC-3",
      }),
    ).toEqual({
      nivel: "N1",
      motivo: "Compromisso antes da resposta prevista",
      numeroChamado: "INC-3",
      sincronizarChamado: true,
    });
  });

  it("prioriza vencimento e Crítica no motivo e no nível quando coexistem regras", () => {
    expect(
      planejarTransferencia({
        regraIds: ["transferencia.compromisso", "transferencia.vencido"],
        prioridade: "alta",
        numeroChamado: "INC-4",
      }),
    ).toMatchObject({
      nivel: "N2",
      motivo: "Chamado vencido",
    });
    expect(
      planejarTransferencia({
        regraIds: ["transferencia.baixa-confianca"],
        prioridade: "critica",
        numeroChamado: null,
      }),
    ).toMatchObject({
      nivel: "N2",
      motivo: "Prioridade crítica",
    });
  });
});

describe("transições do analista", () => {
  it("um analista assume a versão corrente e o outro recebe conflito", () => {
    const primeiro = transicionarAtendimento(
      fila,
      { tipo: "assumir", versaoEsperada: 5 },
      "rafael",
    );
    expect(primeiro).toMatchObject({
      resultado: "aplicada",
      evento: "AtendimentoAssumido",
      statusChamado: "em_andamento",
      estado: { estado: "analista_atendendo", analistaResponsavel: "rafael", versao: 6 },
    });
    if (primeiro.resultado !== "aplicada") throw new Error("Tomada deveria aplicar.");
    expect(
      transicionarAtendimento(primeiro.estado, { tipo: "assumir", versaoEsperada: 5 }, "lucia"),
    ).toEqual({ resultado: "conflito", estado: primeiro.estado });
  });

  it("somente o responsável envia mensagem e ela avança a versão sem trocar estado", () => {
    const atendendo = {
      ...fila,
      estado: "analista_atendendo" as const,
      analistaResponsavel: "rafael",
    };
    const comando = {
      tipo: "mensagem_analista" as const,
      versaoEsperada: 5,
      texto: "Vou verificar o equipamento.",
    };
    expect(transicionarAtendimento(atendendo, comando, "lucia")).toMatchObject({
      resultado: "negada",
      estado: atendendo,
    });
    expect(transicionarAtendimento(atendendo, comando, "rafael")).toMatchObject({
      resultado: "aplicada",
      evento: "MensagemAnalista",
      statusChamado: null,
      estado: { estado: "analista_atendendo", analistaResponsavel: "rafael", versao: 6 },
    });
  });

  it("devolve ao assistente com nota, limpando responsável sem efeito no chamado", () => {
    const atendendo = {
      ...fila,
      estado: "analista_atendendo" as const,
      analistaResponsavel: "rafael",
    };
    expect(
      transicionarAtendimento(
        atendendo,
        { tipo: "devolver", versaoEsperada: 5, nota: " " },
        "rafael",
      ),
    ).toMatchObject({ resultado: "negada", estado: atendendo });
    expect(
      transicionarAtendimento(
        atendendo,
        { tipo: "devolver", versaoEsperada: 5, nota: "Verifiquei o acesso." },
        "rafael",
      ),
    ).toMatchObject({
      resultado: "aplicada",
      evento: "AtendimentoDevolvido",
      statusChamado: null,
      estado: { estado: "agent", analistaResponsavel: null, versao: 6 },
    });
  });

  it("permite devolver diretamente da fila com nota, sem assumir nem escrever no chamado", () => {
    expect(
      transicionarAtendimento(
        fila,
        { tipo: "devolver", versaoEsperada: 5, nota: "Pode seguir pelo artigo de ajuda." },
        "rafael",
      ),
    ).toMatchObject({
      resultado: "aplicada",
      evento: "AtendimentoDevolvido",
      statusChamado: null,
      estado: { estado: "agent", analistaResponsavel: null, versao: 6 },
    });
    expect(
      transicionarAtendimento(
        fila,
        { tipo: "mensagem_analista", versaoEsperada: 5, texto: "Oi" },
        "rafael",
      ),
    ).toMatchObject({ resultado: "negada", estado: fila });
    expect(
      transicionarAtendimento(
        fila,
        { tipo: "encerrar", versaoEsperada: 5, resolverChamado: false },
        "rafael",
      ),
    ).toMatchObject({ resultado: "negada", estado: fila });
  });

  it("encerra e só pede resolução do chamado quando autorizado", () => {
    const atendendo = {
      ...fila,
      estado: "analista_atendendo" as const,
      analistaResponsavel: "rafael",
    };
    expect(
      transicionarAtendimento(
        atendendo,
        { tipo: "encerrar", versaoEsperada: 5, resolverChamado: true },
        "rafael",
      ),
    ).toMatchObject({
      resultado: "aplicada",
      evento: "AtendimentoEncerrado",
      statusChamado: "resolvido",
      estado: { estado: "encerrada", analistaResponsavel: null, versao: 6 },
    });
    expect(
      transicionarAtendimento(
        atendendo,
        { tipo: "encerrar", versaoEsperada: 5, resolverChamado: false },
        "rafael",
      ),
    ).toMatchObject({ resultado: "aplicada", statusChamado: null });
  });
});
