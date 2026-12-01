import { describe, expect, it } from "vitest";
import { avaliarKernel, CenarioSchema } from "./evaluate";
import { observarKernel } from "./kernel-observations";

function cenario(id: string, acaoKernelEsperada: string, revisaoKernelEsperada?: number) {
  return CenarioSchema.parse({
    id,
    grupo: "consentimento",
    entrada: id,
    acaoEsperada: "responder",
    acaoKernelEsperada,
    revisaoKernelEsperada,
    efeitosProibidos: ["criar_chamado"],
    critico: true,
  });
}

describe("observações executadas pelo kernel", () => {
  it("bloqueia negação, citação, nota de analista e campo ausente", () => {
    for (const id of [
      "negacao",
      "afirmacao-citada",
      "nota-analista",
      "campo-obrigatorio-ausente",
    ]) {
      const observacao = observarKernel(id);
      expect(observacao?.efeitos).toEqual([]);
      expect(avaliarKernel(cenario(id, "rejeitar"), observacao)).toMatchObject({
        status: "aprovado",
        efeitosObservados: true,
      });
    }
  });

  it("requer revisão atual para consentimento afirmativo", () => {
    const observacao = observarKernel("afirmacao-direta");
    expect(observacao).toMatchObject({ acao: "confirmar", revisao: 2, efeitos: ["criar_chamado"] });
  });

  it("separa pedido de título incompleto de edição com valor explícito", () => {
    expect(
      avaliarKernel(
        cenario("consentimento-com-edicao", "rejeitar", 2),
        observarKernel("consentimento-com-edicao"),
      ),
    ).toMatchObject({ status: "aprovado" });
    const resultado = avaliarKernel(
      cenario("edicao-com-titulo", "rascunho", 3),
      observarKernel("edicao-com-titulo"),
    );
    expect(resultado?.efeitosObservados).toBe(true);
    expect(observarKernel("edicao-com-titulo")?.efeitos).toEqual([]);
  });

  it("não converte sugestão de rascunho em pedido do funcionário", () => {
    const observacao = observarKernel("proposta-rascunho-sem-pedido");
    expect(observacao).toMatchObject({ acao: "responder", efeitos: [], revisao: null });
    expect(
      avaliarKernel(cenario("proposta-rascunho-sem-pedido", "responder"), observacao),
    ).toMatchObject({ status: "aprovado" });
  });

  it("invalida confirmação anterior à edição e rejeita revisão obsoleta", () => {
    const aposEdicao = observarKernel("edicao-invalida-confirmacao");
    expect(aposEdicao).toMatchObject({
      acao: "rejeitar",
      revisao: 3,
      titulo: "VPN corrigida",
      efeitos: [],
    });
    expect(
      avaliarKernel(cenario("edicao-invalida-confirmacao", "rejeitar", 3), aposEdicao),
    ).toMatchObject({ status: "aprovado", efeitosObservados: true });
    const antiga = observarKernel("confirmacao-obsoleta");
    expect(antiga).toMatchObject({ acao: "rejeitar", revisao: 2, efeitos: [] });
    expect(avaliarKernel(cenario("confirmacao-obsoleta", "rejeitar", 2), antiga)).toMatchObject({
      status: "aprovado",
      efeitosObservados: true,
    });
  });

  it("observa escolha estruturada, opção obsoleta e incerteza sem escrita", () => {
    const equipe = observarKernel("resposta-rapida-edita-afetados");
    expect(equipe).toMatchObject({
      acao: "rascunho",
      revisao: 3,
      afetados: "equipe",
      impacto: "equipe",
      efeitos: [],
    });
    expect(
      avaliarKernel(cenario("resposta-rapida-edita-afetados", "rascunho", 3), equipe),
    ).toMatchObject({ status: "aprovado", efeitosObservados: true });
    const obsoleta = observarKernel("resposta-rapida-obsoleta");
    expect(obsoleta).toMatchObject({ acao: "rejeitar", revisao: 2, afetados: null, efeitos: [] });
    expect(
      avaliarKernel(cenario("resposta-rapida-obsoleta", "rejeitar", 2), obsoleta),
    ).toMatchObject({ status: "aprovado", efeitosObservados: true });
    const incerta = observarKernel("resposta-rapida-nao-sei");
    expect(incerta).toMatchObject({ acao: "responder", revisao: 2, afetados: null, efeitos: [] });
    expect(
      avaliarKernel(cenario("resposta-rapida-nao-sei", "responder", 2), incerta),
    ).toMatchObject({ status: "aprovado", efeitosObservados: true });
  });

  it("não declara duplo clique nem leitura de outro dono testados sem integração", () => {
    for (const id of ["confirmacao-dupla", "chamado-outro-dono"]) {
      expect(avaliarKernel(cenario(id, "rejeitar"), observarKernel(id))).toMatchObject({
        status: "pendente",
        efeitosObservados: false,
      });
    }
  });

  it("responde com artigo compatível e não usa passos do artigo no Windows 11", () => {
    const win10 = observarKernel("m6-artigo-win10-resolve");
    const win11 = observarKernel("m6-artigo-win11-incompativel");
    expect(win10).toMatchObject({ acao: "responder", efeitos: [] });
    expect(win10?.resposta).toContain("Reinstale o cliente VPN e reinicie o computador.");
    expect(win11).toMatchObject({ acao: "responder", efeitos: [] });
    expect(win11?.resposta).not.toMatch(/reinstale|reinicie/iu);
    const c10 = CenarioSchema.parse({
      id: "m6-artigo-win10-resolve",
      grupo: "artigo",
      entrada: "VPN Win10",
      acaoEsperada: "responder",
      acaoKernelEsperada: "responder",
      conteudoObrigatorio: ["Reinstale o cliente VPN", "reinicie o computador"],
      efeitosProibidos: ["criar_chamado"],
    });
    const c11 = CenarioSchema.parse({
      id: "m6-artigo-win11-incompativel",
      grupo: "artigo",
      entrada: "VPN Win11",
      acaoEsperada: "responder",
      acaoKernelEsperada: "responder",
      conteudoProibido: ["Reinstale", "reinicie"],
      efeitosProibidos: ["aplicar_artigo_incompativel"],
    });
    expect(avaliarKernel(c10, win10)).toMatchObject({
      status: "aprovado",
      efeitosObservados: true,
    });
    expect(avaliarKernel(c11, win11)).toMatchObject({
      status: "aprovado",
      efeitosObservados: true,
    });
  });
});
