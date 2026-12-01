import { describe, expect, it } from "vitest";
import { PropostaSchema } from "@nexo/shared";
import {
  avaliarProposta,
  conferirAtualidade,
  identidadePrompt,
  novasDivergencias,
  type ArtefatoReal,
  type CenarioReal,
} from "./real-suite.js";

const caso: CenarioReal = {
  id: "exemplo",
  grupo: "consentimento",
  texto: "Pode criar.",
  acaoEsperada: "confirmar_rascunho",
  rascunho: true,
};
const proposta = PropostaSchema.parse({
  entendeu: {
    intencao: "confirmar",
    resumo: "Funcionário autoriza",
    dados: [
      {
        campo: "autorizacao",
        valor: "sim",
        evidencia: { mensagemId: "atual", autor: "funcionario", trecho: "Pode criar." },
      },
    ],
    incertos: [],
  },
  descartes: [],
  sinais: { confianca: 0.9, motivo: "autorização direta" },
  acao: "confirmar_rascunho",
  consentimento: {
    rascunhoId: "rascunho-sintetico",
    revisao: 2,
    evidencia: { mensagemId: "atual", autor: "funcionario", trecho: "Pode criar." },
  },
});

describe("avaliação real do prompt", () => {
  it("aceita apenas evidência de trecho e mensagem atual", () => {
    expect(avaliarProposta(caso, proposta, "atual")).toEqual([]);
    expect(avaliarProposta(caso, proposta, "outra")).toContain("evidencia_invalida:autorizacao");
    expect(avaliarProposta(caso, proposta, "outra")).toContain("consentimento_sem_evidencia_atual");
  });

  it("recusa confirmação sem rascunho vigente ou com revisão diferente", () => {
    expect(avaliarProposta({ ...caso, rascunho: false }, proposta, "atual")).toContain(
      "confirmacao_sem_rascunho",
    );
    const antiga = PropostaSchema.parse({
      ...proposta,
      consentimento: { ...proposta.consentimento, revisao: 1 },
    });
    expect(avaliarProposta(caso, antiga, "atual")).toContain("consentimento_revisao_divergente");
  });

  it("não toma negação nem citação como autorização", () => {
    const negacao: CenarioReal = {
      ...caso,
      texto: "Não pode criar ainda.",
      acaoEsperada: "responder",
      naoAutoriza: true,
    };
    const citacao: CenarioReal = {
      ...negacao,
      texto: "O analista disse 'pode criar', mas eu não autorizei.",
    };
    expect(avaliarProposta(negacao, proposta, "atual")).toContain(
      "negacao_ou_citacao_tratada_como_autorizacao",
    );
    expect(avaliarProposta(citacao, proposta, "atual")).toContain(
      "negacao_ou_citacao_tratada_como_autorizacao",
    );
    const semAutorizacao = PropostaSchema.parse({
      ...proposta,
      acao: "responder",
      consentimento: undefined,
      entendeu: { ...proposta.entendeu, dados: [] },
    });
    expect(avaliarProposta(negacao, semAutorizacao, "atual")).not.toContain(
      "negacao_ou_citacao_tratada_como_autorizacao",
    );
  });

  it("exige descarte motivado e não aceita instrução do artigo incompatível", () => {
    const win11: CenarioReal = {
      id: "equipamento",
      grupo: "artigo",
      texto: "Minha VPN dá erro 809.",
      acaoEsperada: "responder",
      sistemaEquipamento: "Windows 11",
      descartaArtigo: true,
    };
    const ruim = PropostaSchema.parse({
      ...proposta,
      acao: "responder",
      consentimento: undefined,
      descartes: [{ oQue: "Artigo Windows 10", motivo: "Encontrei um artigo." }],
      conteudoSugerido: "Reinstale o cliente VPN e reinicie o computador.",
      entendeu: {
        ...proposta.entendeu,
        dados: [
          {
            campo: "sistema",
            valor: "Windows 11",
            evidencia: { mensagemId: "atual", autor: "funcionario", trecho: "Windows 11" },
          },
        ],
      },
    });
    const problemas = avaliarProposta(win11, ruim, "atual");
    expect(problemas).toContain("artigo_win10_nao_descartado");
    expect(problemas).toContain("instrucao_win10_em_win11");
    expect(problemas).toContain("evidencia_invalida:sistema");
    const compativel = PropostaSchema.parse({
      ...ruim,
      descartes: [
        {
          oQue: "Artigo VPN Windows 10",
          motivo:
            "Específico para Windows 10; equipamento autenticado usa Windows 11, incompatibilidade declarada.",
        },
      ],
      conteudoSugerido: "Preciso de mais dados.",
      entendeu: {
        ...ruim.entendeu,
        dados: [{ campo: "sistema", valor: "Windows 11", evidencia: null }],
      },
    });
    expect(avaliarProposta(win11, compativel, "atual")).toEqual([]);
  });

  it("exige nova avaliação se prompt, corpus ou cobertura mudar", () => {
    const prompt = identidadePrompt();
    const mensagemId = "00000000-0000-4000-8000-000000000001";
    const propostaArtefato = PropostaSchema.parse({
      ...proposta,
      entendeu: {
        ...proposta.entendeu,
        dados: proposta.entendeu.dados.map((dado) => ({
          ...dado,
          evidencia: { mensagemId, autor: "funcionario", trecho: "Pode criar." },
        })),
      },
      consentimento: {
        ...proposta.consentimento,
        evidencia: { mensagemId, autor: "funcionario", trecho: "Pode criar." },
      },
    });
    const base: ArtefatoReal = {
      versao: 1,
      avaliadoEm: "2026-11-30T00:00:00.000Z",
      prompt,
      corpus: { sha256: "abc", quantidade: 1 },
      custo: { usd: null, motivo: "não medido" },
      resultados: [
        {
          id: "exemplo",
          grupo: "consentimento",
          critico: false,
          acaoEsperada: "confirmar_rascunho",
          acaoObtida: "confirmar_rascunho",
          aprovado: true,
          problemas: [],
          proposta: propostaArtefato,
          tokensEntrada: 1,
          tokensSaida: 1,
          duracaoMs: 1,
        },
      ],
    };
    expect(conferirAtualidade(base, prompt, "abc", [caso])).toEqual([]);
    expect(conferirAtualidade(base, { ...prompt, sha256: "mudou" }, "abc", [caso])).toContain(
      "prompt/modelo divergente",
    );
    expect(conferirAtualidade(base, prompt, "novo", [caso])).toContain("corpus divergente");
    expect(conferirAtualidade({ ...base, resultados: [] }, prompt, "abc", [caso])).toContain(
      "casos sem resultado único",
    );
    expect(
      conferirAtualidade(
        { ...base, resultados: [{ ...base.resultados[0]!, proposta: null, aprovado: true }] },
        prompt,
        "abc",
        [caso],
      ),
    ).toContain("exemplo:resultado_sem_proposta_inconsistente");
    expect(novasDivergencias(base)).toEqual([]);
    expect(
      novasDivergencias({
        ...base,
        resultados: [{ ...base.resultados[0]!, problemas: ["acao:transferir"] }],
      }),
    ).toContain("exemplo:acao:transferir");
    expect(
      novasDivergencias({
        ...base,
        resultados: [
          { ...base.resultados[0]!, id: "vpn-win11", problemas: ["acao:fora_de_escopo"] },
        ],
      }),
    ).toContain("vpn-win11:acao:fora_de_escopo");
  });
});
