import { describe, expect, it } from "vitest";
import {
  CAMPOS_EDITAVEIS_RASCUNHO,
  CamposEditaveisRascunhoSchema,
  EntradaSchema,
  EstadoConversaSchema,
  OperacaoSchema,
  PropostaSchema,
  RascunhoSchema,
  ReciboSchema,
} from "../src/index.js";
import {
  confirmacaoDupla,
  consentimentoPorTexto,
  disputaAnalistas,
  rascunhoTipado,
  reciboPerdido,
  statusForaDeOrdem,
  transferenciaSemChamado,
} from "../src/examples.js";

describe("exemplos de contrato M0", () => {
  it("duas confirmações da mesma revisão apontam uma operação", () => {
    confirmacaoDupla.entradas.forEach((entrada) =>
      expect(EntradaSchema.safeParse(entrada).success).toBe(true),
    );
    expect(OperacaoSchema.safeParse(confirmacaoDupla.operacao).success).toBe(true);
    expect(
      confirmacaoDupla.entradas.map((entrada) => `${entrada.rascunhoId}:${entrada.revisao}`),
    ).toEqual(["rascunho-vpn:2", "rascunho-vpn:2"]);
    expect(confirmacaoDupla.operacao.revisao).toBe(2);
  });

  it("repetição após perda do recibo conserva chave e número", () => {
    expect(ReciboSchema.safeParse(reciboPerdido.primeiro).success).toBe(true);
    expect(ReciboSchema.safeParse(reciboPerdido.repeticao).success).toBe(true);
    expect(reciboPerdido.repeticao).toEqual(reciboPerdido.primeiro);
    expect(reciboPerdido.mesmaChave).toBe(reciboPerdido.primeiro.operacaoId);
  });

  it("transferência da conversa não requer chamado", () => {
    expect(EntradaSchema.safeParse(transferenciaSemChamado.entrada).success).toBe(true);
    expect(EstadoConversaSchema.safeParse(transferenciaSemChamado.estado).success).toBe(true);
    expect(transferenciaSemChamado.numeroChamado).toBeNull();
    expect(transferenciaSemChamado.estado.estado).toBe("aguardando_analista");
  });

  it("disputa expressa versão e responsável únicos, com conflito 409", () => {
    expect(EstadoConversaSchema.safeParse(disputaAnalistas.vencedor).success).toBe(true);
    expect(disputaAnalistas.vencedor.versao).toBe(disputaAnalistas.versaoEsperada + 1);
    expect(disputaAnalistas.perdedor).toMatchObject({ statusHttp: 409, versaoAtual: 5 });
  });

  it("consentimento afirmativo aponta mensagem e revisão; demais sentidos não autorizam", () => {
    expect(PropostaSchema.safeParse(consentimentoPorTexto.afirmativo).success).toBe(true);
    expect(consentimentoPorTexto.afirmativo.consentimento.evidencia.autor).toBe("funcionario");
    expect(
      [
        consentimentoPorTexto.negado,
        consentimentoPorTexto.citado,
        consentimentoPorTexto.notaAnalista,
      ].every((caso) => caso.acaoEsperada === "responder"),
    ).toBe(true);
    expect(consentimentoPorTexto.edicao.novaRevisao).toBe(3);
  });

  it("sequência nova vence; sequência atrasada tem recibo superado estável", () => {
    expect(OperacaoSchema.safeParse(statusForaDeOrdem.segunda).success).toBe(true);
    expect(OperacaoSchema.safeParse(statusForaDeOrdem.primeira).success).toBe(true);
    expect(ReciboSchema.safeParse(statusForaDeOrdem.reciboSuperado).success).toBe(true);
    expect(statusForaDeOrdem.segunda.sequencia).toBeGreaterThan(
      statusForaDeOrdem.primeira.sequencia,
    );
    expect(statusForaDeOrdem.reciboSuperado.resultado).toBe("superada");
  });

  it("tipa o rascunho e limita a edição aos campos editáveis", () => {
    expect(RascunhoSchema.safeParse(rascunhoTipado.rascunho).success).toBe(true);
    expect(EntradaSchema.safeParse(rascunhoTipado.edicao).success).toBe(true);
    expect(CAMPOS_EDITAVEIS_RASCUNHO).toEqual([
      "titulo",
      "descricao",
      "tipo",
      "categoria",
      "afetados",
    ]);
    expect(
      CamposEditaveisRascunhoSchema.parse({
        ...rascunhoTipado.edicaoComCampoCalculado,
        perguntasFeitas: 0,
      }),
    ).toEqual({ titulo: "VPN parada" });
    expect(CamposEditaveisRascunhoSchema.parse(rascunhoTipado.edicaoComCampoCalculado)).toEqual({
      titulo: "VPN parada",
    });
    expect(CamposEditaveisRascunhoSchema.safeParse(rascunhoTipado.categoriaInvalida).success).toBe(
      false,
    );
  });
});
