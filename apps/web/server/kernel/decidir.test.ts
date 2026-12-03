import { describe, expect, it } from "vitest";
import type { Entrada, EstadoConversa, Proposta } from "@nexo/shared";
import { redigirResposta } from "../redacao/respostas";
import { decidir, type ContextoKernel } from "./decidir";
import { decidirMensagem } from "./decidir-mensagem";
import type { Decisao } from "./decidir-tipos";

const conversaId = "conversa-bruno";
const clienteId = "123e4567-e89b-42d3-a456-426614174001";
const estado: EstadoConversa = {
  conversaId,
  versao: 1,
  estado: "agent",
  funcionarioId: "bruno",
  analistaResponsavel: null,
  rascunho: {
    id: "r-1",
    revisao: 2,
    campos: {
      tipo: "INC",
      titulo: "VPN 809",
      descricao: "Erro 809 no Windows 11",
      categoria: "Rede e VPN",
      afetados: "pessoa",
    },
  },
};
const contexto: ContextoKernel = {
  donoId: "bruno",
  agora: new Date("2026-11-30T13:00:00Z"),
  prioridade: "alta",
  candidatos: [],
  calendario: { feriados: [] },
  operacaoId: "123e4567-e89b-42d3-a456-426614174000",
};
const clique: Entrada = {
  tipo: "confirmar_rascunho",
  conversaId,
  clienteId,
  rascunhoId: "r-1",
  revisao: 2,
};
const proposta: Proposta = {
  entendeu: { intencao: "confirmar", resumo: "Autoriza criar", dados: [], incertos: [] },
  descartes: [],
  sinais: { confianca: 0.9, motivo: "direto" },
  acao: "confirmar_rascunho",
  consentimento: {
    rascunhoId: "r-1",
    revisao: 2,
    evidencia: { mensagemId: clienteId, autor: "funcionario", trecho: "Pode criar" },
  },
};

describe("kernel de confirmação M1", () => {
  it("autoriza um efeito com dono derivado do contexto e revisão vigente", () => {
    const decisao = decidir(estado, clique, contexto);
    expect(decisao.acao).toBe("confirmar");
    expect(decisao.operacao).toMatchObject({
      tipo: "criar_chamado",
      donoId: "bruno",
      revisao: 2,
      payload: { donoId: "bruno", prioridade: "alta" },
    });
  });

  it("bloqueia revisão antiga e prioridade não comprovada", () => {
    expect(decidir(estado, { ...clique, revisao: 1 }, contexto).operacao).toBeNull();
    expect(decidir(estado, clique, { ...contexto, prioridade: null }).operacao).toBeNull();
  });

  it("apresenta nova revisão antes de converter o mesmo problema aberto em atualização", () => {
    const candidato = {
      numero: "INC-20311",
      donoId: "bruno",
      titulo: "VPN 809",
      categoria: "Rede e VPN" as const,
      status: "aberto" as const,
      resolvidoEm: null,
    };
    const revisao = decidir(estado, clique, { ...contexto, candidatos: [candidato] });
    expect(revisao).toMatchObject({
      acao: "rascunho",
      operacao: null,
      estado: {
        rascunho: {
          revisao: 3,
          campos: { acaoAlvo: "atualizar_chamado", numeroChamadoAlvo: "INC-20311" },
        },
      },
    });
    expect(
      decidir(revisao.estado, { ...clique, revisao: 3 }, { ...contexto, candidatos: [candidato] })
        .operacao,
    ).toMatchObject({ tipo: "atualizar_chamado", payload: { numeroChamado: "INC-20311" } });
    expect(
      decidir(estado, clique, { ...contexto, candidatos: [{ ...candidato, donoId: "ana" }] })
        .operacao,
    ).toMatchObject({ tipo: "criar_chamado" });
  });

  it("revisa destino já exibido quando o chamado muda de estado", () => {
    const antigo = {
      ...estado,
      rascunho: {
        ...estado.rascunho!,
        campos: {
          ...estado.rascunho!.campos,
          acaoAlvo: "atualizar_chamado" as const,
          numeroChamadoAlvo: "INC-20311",
        },
      },
    };
    const resolvido = {
      numero: "INC-20311",
      donoId: "bruno",
      titulo: "VPN 809",
      categoria: "Rede e VPN" as const,
      status: "resolvido" as const,
      resolvidoEm: "2026-11-20T13:00:00Z",
    };
    const revisao = decidir(antigo, clique, { ...contexto, candidatos: [resolvido] });
    expect(revisao).toMatchObject({
      acao: "rascunho",
      operacao: null,
      estado: { rascunho: { revisao: 3, campos: { acaoAlvo: "criar_chamado" } } },
    });
    expect(
      decidir(revisao.estado, { ...clique, revisao: 3 }, { ...contexto, candidatos: [resolvido] })
        .operacao?.tipo,
    ).toBe("criar_chamado");
  });

  it("nega frase negativa, citação e pedido de edição em confirmação textual", () => {
    for (const texto of [
      "Não pode criar ainda",
      "O analista disse 'Pode criar'",
      "Pode criar, mas troca o título",
    ]) {
      const entrada: Entrada = {
        tipo: "mensagem",
        conversaId,
        clienteId,
        texto,
        revisaoApresentada: { rascunhoId: "r-1", revisao: 2 },
      };
      expect(decidir(estado, entrada, { ...contexto, proposta }).operacao).toBeNull();
    }
  });

  it("aceita confirmação textual direta só com evidência e revisão da mensagem atual", () => {
    const entrada: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Pode criar",
      revisaoApresentada: { rascunhoId: "r-1", revisao: 2 },
    };
    expect(decidir(estado, entrada, { ...contexto, proposta }).operacao?.tipo).toBe(
      "criar_chamado",
    );
    expect(
      decidir(estado, { ...entrada, revisaoApresentada: null }, { ...contexto, proposta }).operacao,
    ).toBeNull();
  });

  it("aceita variações de autorização classificadas pelo modelo com evidência literal", () => {
    for (const texto of ["Manda ver.", "Sim, pode.", "Ok, pode seguir", "Confirmo"]) {
      const entrada: Entrada = {
        tipo: "mensagem",
        conversaId,
        clienteId,
        texto,
        revisaoApresentada: { rascunhoId: "r-1", revisao: 2 },
      };
      const comEvidencia: Proposta = {
        ...proposta,
        consentimento: {
          rascunhoId: "r-1",
          revisao: 2,
          evidencia: { mensagemId: clienteId, autor: "funcionario", trecho: texto },
        },
      };
      const decisao = decidir(estado, entrada, { ...contexto, proposta: comEvidencia });
      expect(decisao.operacao?.tipo, texto).toBe("criar_chamado");
      expect(decisao.regras).toContain("consentimento.texto");
    }
  });

  it("barra pergunta, condição e adiamento mesmo quando o modelo propõe confirmar", () => {
    for (const texto of ["Pode criar?", "Pode criar se o gestor aprovar", "Pode criar depois"]) {
      const entrada: Entrada = {
        tipo: "mensagem",
        conversaId,
        clienteId,
        texto,
        revisaoApresentada: { rascunhoId: "r-1", revisao: 2 },
      };
      const decisao = decidir(estado, entrada, { ...contexto, proposta });
      expect(decisao.operacao, texto).toBeNull();
      expect(decisao).toMatchObject({
        acao: "rejeitar",
        resposta: { codigo: "confirmacao_textual_recusada" },
        regras: ["consentimento.texto"],
      });
    }
  });

  it("pausa o agent em atendimento humano e transfere sem chamado", () => {
    expect(
      decidir({ ...estado, estado: "aguardando_analista" }, clique, contexto).operacao,
    ).toBeNull();
    const decisao = decidir(
      { ...estado, rascunho: null },
      { tipo: "pedir_analista", conversaId, clienteId },
      contexto,
    );
    expect(decisao).toMatchObject({
      acao: "transferir",
      estado: { estado: "aguardando_analista" },
      operacao: null,
    });
  });

  it("recusa transferência sugerida sem pedido humano, Crítica ou baixa confiança", () => {
    const entrada: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Minha VPN dá erro 809. Só eu estou afetado e não consigo trabalhar.",
    };
    const propostaDeTransferencia: Proposta = {
      ...proposta,
      acao: "transferir",
      sinais: { confianca: 0.75, motivo: "incidente" },
    };
    const decisao = decidir({ ...estado, rascunho: null }, entrada, {
      ...contexto,
      proposta: propostaDeTransferencia,
      camposPropostos: {
        titulo: "VPN 809",
        descricao: entrada.texto,
        tipo: "INC",
        categoria: "Rede e VPN",
        afetados: "pessoa",
        prioridade: "alta",
      },
    });
    expect(decisao.acao).toBe("responder");
    expect(decisao.estado.estado).toBe("agent");
    expect(decisao.operacao).toBeNull();
  });

  it("apresenta rascunho quando o funcionário pede abertura e o modelo sugere resposta", () => {
    const entrada: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Minha VPN dá erro 809. Por favor abra um incidente.",
    };
    const propostaDeResposta: Proposta = {
      ...proposta,
      acao: "responder",
      sinais: { confianca: 0.8, motivo: "orientar" },
    };
    const decisao = decidir({ ...estado, rascunho: null }, entrada, {
      ...contexto,
      proposta: propostaDeResposta,
      camposPropostos: {
        titulo: "VPN 809",
        descricao: entrada.texto,
        tipo: "INC",
        categoria: "Rede e VPN",
        afetados: "pessoa",
        prioridade: "alta",
      },
    });
    expect(decisao.acao).toBe("rascunho");
    expect(decisao.regras).toContain("abertura.pedido-explicito");
    expect(decisao.operacao).toBeNull();
  });

  it("não abre rascunho apenas porque o modelo o sugeriu para uma dúvida", () => {
    const entrada: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Minha VPN dá erro 809 no Windows 10.",
    };
    const sugestao: Proposta = { ...proposta, acao: "propor_rascunho" };
    const resultado = decidir({ ...estado, rascunho: null }, entrada, {
      ...contexto,
      proposta: sugestao,
      camposPropostos: {
        titulo: "VPN 809",
        descricao: entrada.texto,
        tipo: "INC",
        categoria: "Rede e VPN",
        afetados: "pessoa",
        prioridade: "alta",
      },
    });
    expect(resultado).toMatchObject({
      acao: "responder",
      operacao: null,
      estado: { rascunho: null },
    });
  });

  it("responde dúvida com o texto de um artigo selecionado pelo código sem criar chamado", () => {
    const entrada: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Minha VPN dá erro 809 no Windows 10. O que faço?",
    };
    const orientacao = "Reinstale o cliente VPN pelo portal de softwares e reinicie o computador.";
    const resposta = decidir({ ...estado, rascunho: null }, entrada, {
      ...contexto,
      proposta: { ...proposta, acao: "responder" },
      respostaArtigo: { artigoId: "vpn-809-win10", texto: orientacao },
    });
    expect(resposta).toMatchObject({ acao: "responder", operacao: null });
    expect(resposta.resposta).toEqual({ codigo: "artigo", texto: orientacao });
  });

  it("responde a pergunta primeiro e preserva o pedido distinto de abertura", () => {
    const entrada: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto:
        "Como resolvo o erro 809 da VPN no Windows 10? Também quero abrir um chamado de acesso ao SAP.",
    };
    const resposta = decidir({ ...estado, rascunho: null }, entrada, {
      ...contexto,
      proposta: { ...proposta, acao: "propor_rascunho" },
      camposPropostos: {
        titulo: "Acesso SAP",
        descricao: entrada.texto,
        tipo: "INC",
        categoria: "Acesso",
        afetados: "pessoa",
      },
      respostaArtigo: {
        artigoId: "vpn-809-win10",
        texto: "Reinstale o cliente VPN e reinicie o computador.",
      },
    });
    expect(resposta).toMatchObject({
      acao: "responder",
      operacao: null,
      estado: { rascunho: null },
    });
    expect(resposta.resposta.codigo).toBe("artigo_com_pedido_abertura");
    expect(redigirResposta(resposta.resposta)).toContain("Também registrei seu pedido de abertura");
  });

  it("prepara complemento do chamado aberto e só escreve após confirmar a revisão", () => {
    const chamado = {
      numero: "INC-20420",
      donoId: "bruno",
      tipo: "INC" as const,
      titulo: "Acesso SAP",
      descricao: "Falha de acesso",
      categoria: "Acesso" as const,
      prioridade: "media" as const,
      afetados: "pessoa" as const,
      status: "aberto" as const,
      abertoEm: "2026-11-20T13:00:00.000Z",
      atualizadoEm: "2026-11-25T13:00:00.000Z",
      resolvidoEm: null,
      prazoRespostaEm: null,
    };
    const entrada: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Quero complementar este chamado: o erro agora é 809.",
    };
    const ctx = { ...contexto, candidatos: [chamado], chamadoSelecionado: chamado };
    const proposta = decidir({ ...estado, rascunho: null }, entrada, ctx);
    expect(proposta).toMatchObject({
      acao: "rascunho",
      operacao: null,
      estado: {
        rascunho: { campos: { acaoAlvo: "atualizar_chamado", numeroChamadoAlvo: chamado.numero } },
      },
    });
    const rascunho = proposta.estado.rascunho!;
    const confirmacao: Entrada = {
      tipo: "confirmar_rascunho",
      conversaId,
      clienteId,
      rascunhoId: rascunho.id,
      revisao: rascunho.revisao,
    };
    expect(decidir(proposta.estado, confirmacao, ctx).operacao).toMatchObject({
      tipo: "atualizar_chamado",
      payload: { numeroChamado: chamado.numero },
    });
  });

  it("reabre em até sete dias, bloqueia pendência de status e cria novo depois da janela", () => {
    const base = {
      numero: "INC-20150",
      donoId: "bruno",
      tipo: "INC" as const,
      titulo: "Senha SAP bloqueada",
      descricao: "Senha bloqueada",
      categoria: "Acesso" as const,
      prioridade: "media" as const,
      afetados: "pessoa" as const,
      status: "resolvido" as const,
      abertoEm: "2026-11-20T13:00:00.000Z",
      atualizadoEm: "2026-11-26T13:00:00.000Z",
      resolvidoEm: "2026-11-26T13:00:00.000Z",
      prazoRespostaEm: null,
    };
    const entrada: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Quero reabrir este chamado, o acesso falhou novamente.",
    };
    const ctx = { ...contexto, candidatos: [base], chamadoSelecionado: base };
    const rascunho = decidir({ ...estado, rascunho: null }, entrada, ctx);
    expect(rascunho).toMatchObject({
      acao: "rascunho",
      operacao: null,
      estado: { rascunho: { campos: { acaoAlvo: "reabrir_chamado" } } },
    });
    const confirmacao: Entrada = {
      tipo: "confirmar_rascunho",
      conversaId,
      clienteId,
      rascunhoId: rascunho.estado.rascunho!.id,
      revisao: 1,
    };
    expect(decidir(rascunho.estado, confirmacao, ctx).operacao).toMatchObject({
      tipo: "reabrir_chamado",
      payload: { numeroChamado: base.numero },
    });
    expect(
      decidir(rascunho.estado, confirmacao, { ...ctx, statusPendente: true }).operacao,
    ).toBeNull();
    const antigo = { ...base, resolvidoEm: "2026-11-22T13:00:00.000Z" };
    const fora = decidir({ ...estado, rascunho: null }, entrada, {
      ...ctx,
      candidatos: [antigo],
      chamadoSelecionado: antigo,
    });
    expect(fora).toMatchObject({
      acao: "rascunho",
      regras: expect.arrayContaining(["reabertura.fora-janela"]),
      estado: { rascunho: { campos: { acaoAlvo: "criar_chamado" } } },
    });
    const confirmarNovo: Entrada = { ...confirmacao, rascunhoId: fora.estado.rascunho!.id };
    expect(
      decidir(fora.estado, confirmarNovo, {
        ...ctx,
        candidatos: [antigo],
        chamadoSelecionado: antigo,
      }).operacao,
    ).toMatchObject({ tipo: "criar_chamado" });
  });

  it("redireciona assunto fora de TI sem tratar o setor da pessoa como assunto", () => {
    const rh: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Preciso do meu holerite.",
    };
    expect(decidir({ ...estado, rascunho: null }, rh, contexto)).toMatchObject({
      acao: "responder",
      regras: ["escopo.fora-ti"],
      operacao: null,
    });
    const ti: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Sou do Financeiro e meu notebook travou.",
    };
    expect(
      decidir({ ...estado, rascunho: null }, ti, {
        ...contexto,
        proposta: { ...proposta, acao: "fora_de_escopo" },
      }).regras,
    ).not.toContain("escopo.fora-ti");
  });

  it("mantém a precedência das guardas globais e do pipeline de mensagem", () => {
    const conversaDeOutraPessoa = decidir(
      { ...estado, estado: "aguardando_analista" },
      { ...clique, conversaId: "conversa-alheia" },
      contexto,
    );
    expect(conversaDeOutraPessoa).toMatchObject({
      acao: "rejeitar",
      resposta: { codigo: "conversa_nao_encontrada" },
      regras: ["privacidade.dono"],
    });

    const pedidoDeRh: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Preciso do meu holerite.",
    };
    const baixaConfiancaForaDeTi = decidir({ ...estado, rascunho: null }, pedidoDeRh, {
      ...contexto,
      indicadorSeguranca: 0.1,
    });
    expect(baixaConfiancaForaDeTi).toMatchObject({
      acao: "responder",
      resposta: { codigo: "fora_de_ti" },
      regras: ["escopo.fora-ti"],
      operacao: null,
      estado: { estado: "agent" },
    });
  });

  it("aplica pausa e pendência antes de selecionar ou transferir", () => {
    const chamado = {
      numero: "INC-20311",
      donoId: "bruno",
      tipo: "INC" as const,
      titulo: "Acesso SAP",
      descricao: "Falha no acesso",
      categoria: "Acesso" as const,
      prioridade: "media" as const,
      afetados: "pessoa" as const,
      status: "aberto" as const,
      abertoEm: "2026-11-20T13:00:00.000Z",
      atualizadoEm: "2026-11-25T13:00:00.000Z",
      resolvidoEm: null,
      prazoRespostaEm: null,
    };
    const selecao: Entrada = {
      tipo: "selecionar_chamado",
      conversaId,
      clienteId,
      numeroChamado: chamado.numero,
    };
    expect(
      decidir({ ...estado, estado: "aguardando_analista" }, selecao, {
        ...contexto,
        chamadoSelecionado: chamado,
        consultaAtual: true,
      }),
    ).toMatchObject({ acao: "pausado", resposta: { codigo: "atendimento_humano" } });

    const mensagem: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Preciso falar com uma pessoa do suporte.",
    };
    expect(
      decidir(estado, mensagem, {
        ...contexto,
        proposta: { ...proposta, acao: "transferir" },
        operacaoDoRascunho: { status: "pendente", revisao: 2 },
      }),
    ).toMatchObject({
      acao: "rejeitar",
      resposta: { codigo: "envio_em_verificacao" },
      estado: { estado: "agent", versao: estado.versao },
      operacao: null,
    });
  });

  it("prioriza pedido humano explícito antes de redirecionar assunto fora de TI", () => {
    const entrada: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Quero falar com uma pessoa sobre meu holerite.",
    };
    const decisao = decidir({ ...estado, rascunho: null }, entrada, {
      ...contexto,
      proposta: { ...proposta, acao: "transferir" },
      indicadorSeguranca: 0.1,
    });
    expect(decisao).toMatchObject({
      acao: "transferir",
      resposta: { codigo: "transferido" },
      regras: ["transferencia.pedido-explicito"],
      estado: { estado: "aguardando_analista" },
      operacao: null,
    });
  });

  it("prioriza compromisso antes do prazo mesmo em um pedido de complemento", () => {
    const chamado = {
      numero: "INC-20421",
      donoId: "bruno",
      tipo: "INC" as const,
      titulo: "Acesso SAP",
      descricao: "Falha de acesso",
      categoria: "Acesso" as const,
      prioridade: "media" as const,
      afetados: "pessoa" as const,
      status: "aberto" as const,
      abertoEm: "2026-11-20T13:00:00.000Z",
      atualizadoEm: "2026-11-25T13:00:00.000Z",
      resolvidoEm: null,
      prazoRespostaEm: null,
    };
    const entrada: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto:
        "Quero complementar este chamado: o erro voltou. Tenho reunião hoje às 15h e o prazo é amanhã.",
    };
    const decisao = decidir({ ...estado, rascunho: null }, entrada, {
      ...contexto,
      candidatos: [chamado],
      chamadoSelecionado: chamado,
      compromissoEm: new Date("2026-11-30T18:00:00Z"),
      prazoPrevistoEm: new Date("2026-12-01T12:00:00Z"),
    });
    expect(decisao).toMatchObject({
      acao: "responder",
      resposta: { codigo: "compromisso_antes_do_prazo" },
      estado: { estado: "agent", rascunho: null },
      operacao: null,
    });
  });

  it("preserva estado, entrada e contexto ao decidir uma mensagem", () => {
    const estadoEntrada: EstadoConversa = { ...estado, rascunho: null };
    const entrada: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Como resolvo a VPN? Também quero abrir um chamado.",
    };
    const contextoEntrada: ContextoKernel = {
      ...contexto,
      proposta: { ...proposta, acao: "propor_rascunho" },
      camposPropostos: { titulo: "VPN 809", categoria: "Rede e VPN" },
      respostaArtigo: { artigoId: "vpn-809-win11", texto: "Reinicie a VPN." },
    };
    const antes = structuredClone({ estadoEntrada, entrada, contextoEntrada });
    const decisao = decidir(estadoEntrada, entrada, contextoEntrada);
    expect(decisao.resposta.codigo).toBe("artigo_com_pedido_abertura");
    expect({ estadoEntrada, entrada, contextoEntrada }).toEqual(antes);
  });

  it("chama o callback de confirmação somente após consentimento vigente e preserva sua decisão", () => {
    const entrada: Extract<Entrada, { tipo: "mensagem" }> = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Pode criar",
      revisaoApresentada: { rascunhoId: "r-1", revisao: 2 },
    };
    const decisaoDoCallback: Decisao = {
      estado: { ...estado, versao: estado.versao + 3 },
      acao: "rascunho",
      resposta: { codigo: "destino_alterado", destino: "atualizar_chamado" },
      regras: [],
      operacao: null,
    };
    let chamadas = 0;
    const confirmar = (): Decisao => {
      chamadas += 1;
      return decisaoDoCallback;
    };
    const propostaComEvidencia: Proposta = {
      ...proposta,
      acao: "confirmar_rascunho",
      consentimento: {
        rascunhoId: "r-1",
        revisao: 2,
        evidencia: { mensagemId: clienteId, autor: "funcionario", trecho: "Pode criar" },
      },
    };

    const decisao = decidirMensagem(
      estado,
      entrada,
      { ...contexto, proposta: propostaComEvidencia },
      confirmar,
    );
    expect(chamadas).toBe(1);
    expect(decisao).toMatchObject({
      estado: { versao: estado.versao + 3 },
      acao: "rascunho",
      resposta: { codigo: "destino_alterado", destino: "atualizar_chamado" },
      regras: ["consentimento.texto"],
      operacao: null,
    });

    chamadas = 0;
    const negada = decidirMensagem(
      estado,
      { ...entrada, texto: "Pode criar?" },
      { ...contexto, proposta: propostaComEvidencia },
      confirmar,
    );
    expect(chamadas).toBe(0);
    expect(negada).toMatchObject({
      acao: "rejeitar",
      resposta: { codigo: "confirmacao_textual_recusada" },
      operacao: null,
    });
  });

  it("transfere baixa confiança e oferece humano para compromisso antes do prazo", () => {
    const incerto: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Meu sistema falhou e não sei o que fazer.",
    };
    expect(
      decidir({ ...estado, rascunho: null }, incerto, { ...contexto, indicadorSeguranca: 0.49 }),
    ).toMatchObject({
      acao: "transferir",
      regras: ["transferencia.baixa-confianca"],
      estado: { estado: "aguardando_analista" },
    });
    const compromisso: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Tenho reunião hoje às 15h e o prazo do chamado é amanhã.",
    };
    const oferta = decidir({ ...estado, rascunho: null }, compromisso, {
      ...contexto,
      proposta: { ...proposta, acao: "responder" },
      compromissoEm: new Date("2026-11-30T18:00:00Z"),
      prazoPrevistoEm: new Date("2026-12-01T12:00:00Z"),
    });
    expect(oferta).toMatchObject({
      acao: "responder",
      regras: ["transferencia.compromisso"],
      operacao: null,
      estado: { estado: "agent" },
    });
    expect(oferta.resposta).toEqual({ codigo: "compromisso_antes_do_prazo" });
    expect(redigirResposta(oferta.resposta)).toContain("não posso prometer solução");
  });

  it("bloqueia edição e segunda autorização enquanto a revisão já tem operação pendente", () => {
    const emEnvio: ContextoKernel = {
      ...contexto,
      operacaoDoRascunho: { status: "pendente", revisao: 2 },
    };
    const edicao: Entrada = {
      tipo: "editar_rascunho",
      conversaId,
      clienteId,
      rascunhoId: "r-1",
      revisaoEsperada: 2,
      campos: { titulo: "VPN mudou" },
    };
    expect(decidir(estado, edicao, emEnvio)).toMatchObject({
      acao: "rejeitar",
      estado: { rascunho: { revisao: 2 } },
      operacao: null,
    });
    expect(decidir(estado, clique, emEnvio)).toMatchObject({ acao: "pausado", operacao: null });
    const mensagem: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId,
      texto: "Abra outro incidente VPN",
    };
    expect(
      decidir(estado, mensagem, { ...emEnvio, proposta, camposPropostos: { titulo: "Outro" } })
        .operacao,
    ).toBeNull();
    expect(decidir(estado, mensagem, emEnvio).estado.rascunho?.revisao).toBe(2);
  });

  it("exige edição após recusa definitiva e libera a nova revisão", () => {
    const recusada: ContextoKernel = {
      ...contexto,
      operacaoDoRascunho: { status: "recusada", revisao: 2 },
    };
    expect(decidir(estado, clique, recusada).operacao).toBeNull();
    const nova = { ...estado, rascunho: { ...estado.rascunho!, revisao: 3 } };
    expect(decidir(nova, { ...clique, revisao: 3 }, recusada).operacao?.revisao).toBe(3);
  });

  it("aplica resposta rápida apenas ao rascunho e à revisão vigentes", () => {
    const semAfetados: EstadoConversa = {
      ...estado,
      rascunho: {
        id: "r-1",
        revisao: 2,
        campos: {
          tipo: "INC",
          titulo: "VPN 809",
          descricao: "Erro 809",
          categoria: "Rede e VPN",
          urgencia: "parado",
        },
      },
    };
    const entrada: Entrada = {
      tipo: "resposta_rapida",
      conversaId,
      clienteId,
      opcaoId: "afetados:r-1:2:equipe",
    };
    const decisao = decidir(semAfetados, entrada, contexto);
    expect(decisao).toMatchObject({
      acao: "rascunho",
      estado: {
        rascunho: {
          revisao: 3,
          campos: { afetados: "equipe", impacto: "equipe", prioridade: "critica" },
        },
      },
      operacao: null,
    });
    expect(decisao.regras).toContain("prioridade.critica");
    expect(decidir(decisao.estado, entrada, contexto)).toMatchObject({
      acao: "rejeitar",
      operacao: null,
    });
    expect(
      decidir(semAfetados, { ...entrada, opcaoId: "afetados:outro:2:equipe" }, contexto).acao,
    ).toBe("rejeitar");
    expect(
      decidir(semAfetados, entrada, {
        ...contexto,
        operacaoDoRascunho: { status: "pendente", revisao: 2 },
      }).acao,
    ).toBe("rejeitar");
  });

  it("responde não sei sem inventar afetados nem criar operação", () => {
    const semAfetados: EstadoConversa = {
      ...estado,
      rascunho: { id: "r-1", revisao: 2, campos: { titulo: "VPN 809" } },
    };
    const entrada: Entrada = {
      tipo: "resposta_rapida",
      conversaId,
      clienteId,
      opcaoId: "afetados:r-1:2:nao_sei",
    };
    expect(decidir(semAfetados, entrada, contexto)).toMatchObject({
      acao: "responder",
      estado: { rascunho: { revisao: 2, campos: { titulo: "VPN 809" } } },
      operacao: null,
    });
  });
});

describe("orçamento de perguntas", () => {
  const semAfetados: EstadoConversa = {
    ...estado,
    rascunho: {
      id: "r-1",
      revisao: 1,
      campos: { tipo: "INC", titulo: "VPN 809", descricao: "Erro 809", categoria: "Rede e VPN" },
    },
  };
  const mensagem: Entrada = {
    tipo: "mensagem",
    conversaId,
    clienteId,
    texto: "A VPN continua com erro 809 no notebook",
  };
  const ctx: ContextoKernel = {
    ...contexto,
    proposta: { ...proposta, acao: "responder" },
    camposPropostos: { descricao: "A VPN continua com erro 809 no notebook" },
  };

  it("pergunta até o limite, depois oferece um analista sem liberar a confirmação", () => {
    let atual = semAfetados;
    const codigos: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const decisao = decidir(atual, mensagem, ctx);
      expect(decisao.acao).toBe("rascunho");
      codigos.push(decisao.resposta.codigo);
      atual = decisao.estado;
      if (i === 2) {
        expect(decisao.regras).toContain("abertura.orcamento-perguntas");
        expect(decisao.estado.estado).toBe("agent");
      }
    }
    expect(codigos).toEqual(["campos_faltando", "campos_faltando", "orcamento_perguntas_esgotado"]);
    expect(atual.rascunho?.campos.perguntasFeitas).toBe(3);

    const confirmacao = decidir(
      atual,
      { tipo: "confirmar_rascunho", conversaId, clienteId, rascunhoId: "r-1", revisao: 4 },
      ctx,
    );
    expect(confirmacao).toMatchObject({
      acao: "rejeitar",
      operacao: null,
      resposta: { codigo: "campos_faltando_envio", faltando: ["afetados"] },
    });
  });

  it("não consome o orçamento quando a revisão fica completa", () => {
    const completa = decidir(semAfetados, mensagem, {
      ...ctx,
      camposPropostos: { afetados: "pessoa" },
    });
    expect(completa.resposta.codigo).toBe("rascunho_pronto");
    expect(completa.estado.rascunho?.campos.perguntasFeitas).toBeUndefined();
  });

  it("a resposta rápida de afetados também conta a pergunta", () => {
    const quase: EstadoConversa = {
      ...semAfetados,
      rascunho: {
        ...semAfetados.rascunho!,
        campos: { tipo: "INC", titulo: "VPN 809", categoria: "Rede e VPN", perguntasFeitas: 2 },
      },
    };
    const decisao = decidir(
      quase,
      { tipo: "resposta_rapida", conversaId, clienteId, opcaoId: "afetados:r-1:1:pessoa" },
      contexto,
    );
    expect(decisao.resposta).toEqual({
      codigo: "orcamento_perguntas_esgotado",
      faltando: ["descricao", "prioridade"],
    });
    expect(redigirResposta(decisao.resposta)).toContain("falar com um analista");
  });
});
