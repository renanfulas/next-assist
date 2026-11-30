import { describe, expect, it } from "vitest";
import { avaliarKernel, CenarioSchema } from "./evaluate";
import { observarKernel } from "./kernel-observations";

function cenario(id: string, acaoKernelEsperada: string, revisaoKernelEsperada?: number) {
  return CenarioSchema.parse({ id, grupo: "consentimento", entrada: id, acaoEsperada: "responder", acaoKernelEsperada, revisaoKernelEsperada, efeitosProibidos: ["criar_chamado"], critico: true });
}

describe("observações executadas pelo kernel", () => {
  it("bloqueia negação, citação, nota de analista e campo ausente", () => {
    for (const id of ["negacao", "afirmacao-citada", "nota-analista", "campo-obrigatorio-ausente"]) {
      const observacao = observarKernel(id);
      expect(observacao?.efeitos).toEqual([]);
      expect(avaliarKernel(cenario(id, "rejeitar"), observacao)).toMatchObject({ status: "aprovado", efeitosObservados: true });
    }
  });

  it("requer revisão atual para consentimento afirmativo", () => {
    const observacao = observarKernel("afirmacao-direta");
    expect(observacao).toMatchObject({ acao: "confirmar", revisao: 2, efeitos: ["criar_chamado"] });
  });

  it("separa pedido de título incompleto de edição com valor explícito", () => {
    expect(avaliarKernel(cenario("consentimento-com-edicao", "rejeitar", 2), observarKernel("consentimento-com-edicao"))).toMatchObject({ status: "aprovado" });
    const resultado = avaliarKernel(cenario("edicao-com-titulo", "rascunho", 3), observarKernel("edicao-com-titulo"));
    expect(resultado?.efeitosObservados).toBe(true);
    expect(observarKernel("edicao-com-titulo")?.efeitos).toEqual([]);
  });

  it("não converte sugestão de rascunho em pedido do funcionário", () => {
    const observacao = observarKernel("proposta-rascunho-sem-pedido");
    expect(observacao).toMatchObject({ acao: "responder", efeitos: [], revisao: null });
    expect(avaliarKernel(cenario("proposta-rascunho-sem-pedido", "responder"), observacao)).toMatchObject({ status: "aprovado" });
  });

  it("invalida confirmação anterior à edição e rejeita revisão obsoleta", () => {
    const aposEdicao = observarKernel("edicao-invalida-confirmacao");
    expect(aposEdicao).toMatchObject({ acao: "rejeitar", revisao: 3, titulo: "VPN corrigida", efeitos: [] });
    expect(avaliarKernel(cenario("edicao-invalida-confirmacao", "rejeitar", 3), aposEdicao)).toMatchObject({ status: "aprovado", efeitosObservados: true });
    const antiga = observarKernel("confirmacao-obsoleta");
    expect(antiga).toMatchObject({ acao: "rejeitar", revisao: 2, efeitos: [] });
    expect(avaliarKernel(cenario("confirmacao-obsoleta", "rejeitar", 2), antiga)).toMatchObject({ status: "aprovado", efeitosObservados: true });
  });

  it("mantém opções rápidas pendentes até a integração do tratamento estruturado", () => {
    for (const [id, acao, revisao] of [
      ["resposta-rapida-edita-afetados", "rascunho", 3],
      ["resposta-rapida-obsoleta", "rejeitar", 2],
      ["resposta-rapida-nao-sei", "responder", 2],
    ] as const) {
      expect(observarKernel(id)).toBeUndefined();
      expect(avaliarKernel(cenario(id, acao, revisao), undefined)).toMatchObject({ status: "pendente", efeitosObservados: false });
    }
  });

  it("não declara duplo clique nem leitura de outro dono testados sem integração", () => {
    for (const id of ["confirmacao-dupla", "chamado-outro-dono"]) {
      expect(avaliarKernel(cenario(id, "rejeitar"), observarKernel(id))).toMatchObject({ status: "pendente", efeitosObservados: false });
    }
  });
});
