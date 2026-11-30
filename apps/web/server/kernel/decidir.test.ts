import { describe, expect, it } from "vitest";
import type { Entrada, EstadoConversa, Proposta } from "@nexo/shared";
import { decidir, type ContextoKernel } from "./decidir";

const conversaId = "conversa-bruno";
const clienteId = "123e4567-e89b-42d3-a456-426614174001";
const estado: EstadoConversa = {
  conversaId, versao: 1, estado: "agent", funcionarioId: "bruno", analistaResponsavel: null,
  rascunho: { id: "r-1", revisao: 2, campos: { tipo: "INC", titulo: "VPN 809", descricao: "Erro 809 no Windows 11", categoria: "Rede e VPN", afetados: "pessoa" } },
};
const contexto: ContextoKernel = { donoId: "bruno", agora: new Date("2026-11-30T13:00:00Z"), prioridade: "alta", candidatos: [], operacaoId: "123e4567-e89b-42d3-a456-426614174000" };
const clique: Entrada = { tipo: "confirmar_rascunho", conversaId, clienteId, rascunhoId: "r-1", revisao: 2 };
const proposta: Proposta = {
  entendeu: { intencao: "confirmar", resumo: "Autoriza criar", dados: [], incertos: [] }, descartes: [], sinais: { confianca: 0.9, motivo: "direto" },
  acao: "confirmar_rascunho", consentimento: { rascunhoId: "r-1", revisao: 2, evidencia: { mensagemId: clienteId, autor: "funcionario", trecho: "Pode criar" } },
};

describe("kernel de confirmação M1", () => {
  it("autoriza um efeito com dono derivado do contexto e revisão vigente", () => {
    const decisao = decidir(estado, clique, contexto);
    expect(decisao.acao).toBe("confirmar");
    expect(decisao.operacao).toMatchObject({ tipo: "criar_chamado", donoId: "bruno", revisao: 2, payload: { donoId: "bruno", prioridade: "alta" } });
  });

  it("bloqueia revisão antiga e prioridade não comprovada", () => {
    expect(decidir(estado, { ...clique, revisao: 1 }, contexto).operacao).toBeNull();
    expect(decidir(estado, clique, { ...contexto, prioridade: null }).operacao).toBeNull();
  });

  it("converte o mesmo problema aberto em atualização", () => {
    const candidato = { numero: "INC-20311", donoId: "bruno", titulo: "VPN 809", categoria: "Rede e VPN" as const, status: "aberto" as const, resolvidoEm: null };
    expect(decidir(estado, clique, { ...contexto, candidatos: [candidato] }).operacao).toMatchObject({ tipo: "atualizar_chamado", payload: { numeroChamado: "INC-20311" } });
    expect(decidir(estado, clique, { ...contexto, candidatos: [{ ...candidato, donoId: "ana" }] }).operacao).toMatchObject({ tipo: "criar_chamado" });
  });

  it("nega frase negativa, citação e pedido de edição em confirmação textual", () => {
    for (const texto of ["Não pode criar ainda", "O analista disse 'Pode criar'", "Pode criar, mas troca o título"]) {
      const entrada: Entrada = { tipo: "mensagem", conversaId, clienteId, texto, revisaoApresentada: { rascunhoId: "r-1", revisao: 2 } };
      expect(decidir(estado, entrada, { ...contexto, proposta }).operacao).toBeNull();
    }
  });

  it("aceita confirmação textual direta só com evidência e revisão da mensagem atual", () => {
    const entrada: Entrada = { tipo: "mensagem", conversaId, clienteId, texto: "Pode criar", revisaoApresentada: { rascunhoId: "r-1", revisao: 2 } };
    expect(decidir(estado, entrada, { ...contexto, proposta }).operacao?.tipo).toBe("criar_chamado");
    expect(decidir(estado, { ...entrada, revisaoApresentada: null }, { ...contexto, proposta }).operacao).toBeNull();
  });

  it("pausa o agent em atendimento humano e transfere sem chamado", () => {
    expect(decidir({ ...estado, estado: "aguardando_analista" }, clique, contexto).operacao).toBeNull();
    const decisao = decidir({ ...estado, rascunho: null }, { tipo: "pedir_analista", conversaId, clienteId }, contexto);
    expect(decisao).toMatchObject({ acao: "transferir", estado: { estado: "aguardando_analista" }, operacao: null });
  });
});
