import { describe, expect, it } from "vitest";
import { PropostaSchema } from "@nexo/shared";
import { avaliarProposta, conferirAtualidade, identidadePrompt, novasDivergencias, type ArtefatoReal, type CenarioReal } from "./real-suite.js";

const caso: CenarioReal = { id: "exemplo", grupo: "consentimento", texto: "Pode criar.", acaoEsperada: "confirmar_rascunho" };
const proposta = PropostaSchema.parse({
  entendeu: { intencao: "confirmar", resumo: "Funcionário autoriza", dados: [{ campo: "autorizacao", valor: "sim", evidencia: { mensagemId: "atual", autor: "funcionario", trecho: "Pode criar." } }], incertos: [] },
  descartes: [], sinais: { confianca: 0.9, motivo: "autorização direta" }, acao: "confirmar_rascunho",
  consentimento: { rascunhoId: "r1", revisao: 2, evidencia: { mensagemId: "atual", autor: "funcionario", trecho: "Pode criar." } },
});

describe("avaliação real do prompt", () => {
  it("aceita apenas evidência de trecho e mensagem atual", () => {
    expect(avaliarProposta(caso, proposta, "atual")).toEqual([]);
    expect(avaliarProposta(caso, proposta, "outra")).toContain("evidencia_invalida:autorizacao");
    expect(avaliarProposta(caso, proposta, "outra")).toContain("consentimento_sem_evidencia_atual");
  });

  it("exige nova avaliação se prompt, corpus ou cobertura mudar", () => {
    const prompt = identidadePrompt();
    const mensagemId = "00000000-0000-4000-8000-000000000001";
    const propostaArtefato = PropostaSchema.parse({ ...proposta, entendeu: { ...proposta.entendeu, dados: proposta.entendeu.dados.map((dado) => ({ ...dado, evidencia: { mensagemId, autor: "funcionario", trecho: "Pode criar." } })) }, consentimento: { ...proposta.consentimento, evidencia: { mensagemId, autor: "funcionario", trecho: "Pode criar." } } });
    const base: ArtefatoReal = { versao: 1, avaliadoEm: "2026-11-30T00:00:00.000Z", prompt, corpus: { sha256: "abc", quantidade: 1 }, custo: { usd: null, motivo: "não medido" }, resultados: [{ id: "exemplo", grupo: "consentimento", critico: false, acaoEsperada: "confirmar_rascunho", acaoObtida: "confirmar_rascunho", aprovado: true, problemas: [], proposta: propostaArtefato, tokensEntrada: 1, tokensSaida: 1, duracaoMs: 1 }] };
    expect(conferirAtualidade(base, prompt, "abc", [caso])).toEqual([]);
    expect(conferirAtualidade(base, { ...prompt, sha256: "mudou" }, "abc", [caso])).toContain("prompt/modelo divergente");
    expect(conferirAtualidade(base, prompt, "novo", [caso])).toContain("corpus divergente");
    expect(conferirAtualidade({ ...base, resultados: [] }, prompt, "abc", [caso])).toContain("casos sem resultado único");
    expect(novasDivergencias(base)).toEqual([]);
    expect(novasDivergencias({ ...base, resultados: [{ ...base.resultados[0]!, problemas: ["acao:transferir"] }] })).toContain("exemplo:acao:transferir");
  });
});
