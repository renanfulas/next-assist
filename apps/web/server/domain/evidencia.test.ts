import { describe, expect, it } from "vitest";
import { CamposRascunhoSchema, LIMITES, textoGravavel, type Proposta } from "@nexo/shared";
import { extrairDadosDaProposta, verificarEvidencia, type MensagemAutenticada } from "./evidencia";
import { validarRascunho } from "./rascunho";

const mensagem: MensagemAutenticada = {
  id: "m-1",
  autor: "funcionario",
  texto: "Minha VPN dá erro 809. Só eu estou parado.",
};

function proposta(dados: Proposta["entendeu"]["dados"]): Proposta {
  return {
    entendeu: { intencao: "abrir chamado", resumo: "VPN falhou", dados, incertos: [] },
    descartes: [],
    sinais: { confianca: 0.9, motivo: "relato direto" },
    acao: "propor_rascunho",
  };
}

function dado(
  campo: string,
  valor: string,
  trecho: string,
  mensagemId = "m-1",
  autor: "funcionario" | "analista" = "funcionario",
): Proposta["entendeu"]["dados"][number] {
  return { campo, valor, evidencia: { mensagemId, autor, trecho } };
}

describe("evidência autenticada", () => {
  it("extrai apenas sinais apoiados por trecho e mensagem completos", () => {
    const resultado = extrairDadosDaProposta(
      proposta([
        dado("problema", "erro 809", "Minha VPN dá erro 809"),
        dado("afetados", "pessoa", "Só eu"),
        dado("urgencia", "parado", "estou parado"),
      ]),
      [mensagem],
    );
    expect(resultado.campos).toMatchObject({
      titulo: "Minha VPN dá erro 809",
      descricao: mensagem.texto,
      tipo: "INC",
      categoria: "Rede e VPN",
      afetados: "pessoa",
    });
    expect(resultado.classificacao).toMatchObject({
      prioridade: "alta",
      regraId: "prioridade.alta",
    });
    expect(resultado.rejeitados).toEqual([]);
  });

  it("rejeita trecho inventado e valor que não aparece no trecho", () => {
    const resultado = extrairDadosDaProposta(
      proposta([
        dado("problema", "erro 809", "VPN com erro 999"),
        dado("problema", "erro 999", "Minha VPN dá erro 809"),
      ]),
      [mensagem],
    );
    expect(resultado.campos).toEqual({});
    expect(resultado.rejeitados.map((item) => item.motivo)).toEqual([
      "trecho_inexistente",
      "valor_sem_suporte",
    ]);
  });

  it("negação na mensagem completa invalida urgência mesmo se a citação a omite", () => {
    const texto = "Minha VPN dá erro 809. Não estou parado. Não é a equipe toda, só eu.";
    const resultado = extrairDadosDaProposta(
      proposta([
        dado("problema", "erro 809", "Minha VPN dá erro 809"),
        dado("urgencia", "parado", "parado"),
        dado("afetados", "equipe", "equipe"),
      ]),
      [{ ...mensagem, texto }],
    );
    expect(resultado.urgencia).toBeNull();
    expect(resultado.impacto).toBe("pessoa");
    expect(resultado.classificacao).toBeNull();
    expect(resultado.rejeitados.map((item) => item.campo)).toEqual(["urgencia", "afetados"]);
  });

  it("campos ausentes deixam prioridade sem classificação e bloqueiam rascunho", () => {
    const resultado = extrairDadosDaProposta(
      proposta([dado("problema", "erro 809", "Minha VPN dá erro 809")]),
      [{ ...mensagem, texto: "Minha VPN dá erro 809." }],
    );
    expect(resultado.classificacao).toBeNull();
    expect(resultado.campos.afetados).toBeUndefined();
    expect(
      validarRascunho(resultado.campos, resultado.classificacao?.prioridade ?? null),
    ).toMatchObject({
      pronto: false,
      faltando: expect.arrayContaining(["prioridade", "afetados"]),
    });
  });

  it("nunca usa nota de analista ou autor alegado diferente da mensagem", () => {
    const nota = { id: "m-2", autor: "analista" as const, texto: "Equipe parada." };
    expect(
      verificarEvidencia(dado("afetados", "equipe", "Equipe", "m-2", "analista"), [nota]),
    ).toEqual({
      valida: false,
      motivo: "autor_divergente",
    });
    expect(
      verificarEvidencia(dado("afetados", "equipe", "Só eu", "m-1", "analista"), [mensagem]),
    ).toEqual({
      valida: false,
      motivo: "autor_divergente",
    });
  });

  it("não aceita id inexistente ou evidência sem origem", () => {
    expect(
      verificarEvidencia(dado("problema", "erro 809", "erro 809", "m-inventada"), [mensagem]),
    ).toEqual({
      valida: false,
      motivo: "mensagem_desconhecida",
    });
    expect(
      verificarEvidencia({ campo: "problema", valor: "erro 809", evidencia: null }, [mensagem]),
    ).toEqual({
      valida: false,
      motivo: "sem_evidencia",
    });
  });

  it("informações de impacto contraditórias entre mensagens não calculam prioridade", () => {
    const outra = { id: "m-2", autor: "funcionario" as const, texto: "A equipe toda está parada." };
    const resultado = extrairDadosDaProposta(
      proposta([
        dado("afetados", "pessoa", "Só eu"),
        dado("afetados", "equipe", "A equipe", "m-2"),
        dado("urgencia", "parado", "estou parado"),
      ]),
      [mensagem, outra],
    );
    expect(resultado.impacto).toBeNull();
    expect(resultado.campos.afetados).toBeUndefined();
    expect(resultado.classificacao).toBeNull();
    expect(resultado.rejeitados).toContainEqual({ campo: "impacto", motivo: "dados_conflitantes" });
  });

  it("categoria negada no texto completo não é aceita por citação isolada", () => {
    const outra = { ...mensagem, texto: "Não é VPN. Meu monitor está quebrado." };
    const resultado = extrairDadosDaProposta(proposta([dado("categoria", "Rede e VPN", "VPN")]), [
      outra,
    ]);
    expect(resultado.campos.categoria).toBeUndefined();
    expect(resultado.rejeitados).toContainEqual({
      campo: "categoria",
      motivo: "valor_sem_suporte",
    });
  });

  it("não classifica 'não é erro' como incidente", () => {
    const outra = { ...mensagem, texto: "Não é erro. Quero um monitor novo." };
    const resultado = extrairDadosDaProposta(proposta([dado("tipo", "INC", "erro")]), [outra]);
    expect(resultado.campos.tipo).toBeUndefined();
    expect(resultado.rejeitados).toContainEqual({ campo: "tipo", motivo: "valor_sem_suporte" });
  });

  it("preenche o rascunho mínimo do relato real, mesmo com campos livres do modelo", () => {
    const relato = {
      id: "m-1",
      autor: "funcionario" as const,
      texto:
        "Minha VPN dá erro 809 no Windows 11. Só eu estou afetado e não consigo trabalhar. Por favor abra um incidente.",
    };
    const resultado = extrairDadosDaProposta(
      proposta([
        dado("Sistema operacional", "Windows 11", "Windows 11"),
        dado("Código de erro", "809", "erro 809"),
        dado("Pessoas afetadas", "Apenas o funcionário", "Só eu estou afetado"),
        dado("Impacto no trabalho", "Impossibilidade de trabalhar", "não consigo trabalhar"),
      ]),
      [relato],
    );
    expect(resultado.campos).toEqual({
      tipo: "INC",
      categoria: "Rede e VPN",
      titulo: "Minha VPN dá erro 809 no Windows 11",
      descricao: relato.texto,
      afetados: "pessoa",
    });
    expect(resultado.classificacao).toMatchObject({
      prioridade: "alta",
      regraId: "prioridade.alta",
    });
    expect(
      validarRascunho(resultado.campos, resultado.classificacao?.prioridade ?? null).pronto,
    ).toBe(true);
  });

  it("não deriva campos de uma proposta sem nenhuma evidência válida", () => {
    const relato = { ...mensagem, texto: "Minha VPN dá erro 809 no Windows 11." };
    const resultado = extrairDadosDaProposta(
      proposta([dado("Código de erro", "809", "erro 999")]),
      [relato],
    );
    expect(resultado.campos).toEqual({});
    expect(resultado.classificacao).toBeNull();
  });

  it("completa urgência omitida pelo modelo a partir da mensagem autenticada já citada", () => {
    const relato = {
      ...mensagem,
      texto:
        "Minha VPN dá erro 809 no Windows 11. Só eu estou afetado e não consigo trabalhar. Por favor abra um incidente.",
    };
    const resultado = extrairDadosDaProposta(
      proposta([
        dado("Código de erro", "809", "erro 809"),
        dado("Pessoas afetadas", "Apenas o funcionário", "Só eu estou afetado"),
      ]),
      [relato],
    );
    expect(resultado.impacto).toBe("pessoa");
    expect(resultado.urgencia).toBe("parado");
    expect(resultado.classificacao).toMatchObject({
      prioridade: "alta",
      regraId: "prioridade.alta",
    });
    expect(resultado.campos.afetados).toBe("pessoa");
  });

  it("citação válida de outro dado permite inferir sinais explícitos, sem aceitar dado inventado", () => {
    const resultado = extrairDadosDaProposta(
      proposta([
        dado("Código de erro", "809", "erro 809"),
        dado("Pessoas afetadas", "empresa", "Só eu"),
      ]),
      [mensagem],
    );
    expect(resultado.rejeitados).toContainEqual({
      campo: "Pessoas afetadas",
      motivo: "valor_sem_suporte",
    });
    expect(resultado.impacto).toBe("pessoa");
    expect(resultado.urgencia).toBe("parado");
    expect(resultado.classificacao?.prioridade).toBe("alta");
  });

  it("não usa afirmação só citada nem citação do modelo dentro de aspas", () => {
    const relato = {
      ...mensagem,
      texto:
        "O analista escreveu “Só eu estou afetado e não consigo trabalhar”. Minha VPN dá erro 809.",
    };
    const resultado = extrairDadosDaProposta(
      proposta([
        dado("Código de erro", "809", "erro 809"),
        dado("Pessoas afetadas", "pessoa", "Só eu estou afetado"),
      ]),
      [relato],
    );
    expect(resultado.rejeitados).toContainEqual({
      campo: "Pessoas afetadas",
      motivo: "trecho_inexistente",
    });
    expect(resultado.impacto).toBeNull();
    expect(resultado.urgencia).toBeNull();
    expect(resultado.classificacao).toBeNull();
    expect(resultado.campos.titulo).toBe("Minha VPN dá erro 809");
  });

  it("negação explícita não vira urgência no fallback", () => {
    const relato = {
      ...mensagem,
      texto: "Minha VPN dá erro 809. Só eu estou afetado, mas não estou parado.",
    };
    const resultado = extrairDadosDaProposta(
      proposta([dado("Código de erro", "809", "erro 809")]),
      [relato],
    );
    expect(resultado.impacto).toBe("pessoa");
    expect(resultado.urgencia).toBeNull();
    expect(resultado.classificacao).toBeNull();
  });

  it("mensagens autenticadas com impactos conflitantes mantêm a classificação pendente", () => {
    const pessoal = { ...mensagem, texto: "Minha VPN dá erro 809. Só eu estou parado." };
    const coletivo = {
      id: "m-2",
      autor: "funcionario" as const,
      texto: "Agora a equipe está parada por erro na VPN.",
    };
    const resultado = extrairDadosDaProposta(
      proposta([
        dado("Código de erro", "809", "erro 809"),
        dado("Problema", "erro na VPN", "erro na VPN", "m-2"),
      ]),
      [pessoal, coletivo],
    );
    expect(resultado.impacto).toBeNull();
    expect(resultado.classificacao).toBeNull();
    expect(resultado.rejeitados).toContainEqual({ campo: "impacto", motivo: "dados_conflitantes" });
  });

  it("título longo é cortado sem partir o emoji que cai no limite", () => {
    const frase = `${"Minha VPN dá erro 809 ".repeat(5)}${"x".repeat(9)}😀 e continua`;
    expect(frase.slice(0, LIMITES.titulo)).not.toSatisfy(textoGravavel);
    const longa: MensagemAutenticada = { id: "m-1", autor: "funcionario", texto: frase };
    const resultado = extrairDadosDaProposta(proposta([dado("problema", frase, frase)]), [longa]);
    const titulo = resultado.campos.titulo ?? "";
    expect(titulo.length).toBeLessThanOrEqual(LIMITES.titulo);
    expect(titulo).toSatisfy(textoGravavel);
    expect(CamposRascunhoSchema.safeParse(resultado.campos).success).toBe(true);
  });
});
