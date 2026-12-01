import { describe, expect, it } from "vitest";
import { avaliarKernel, CenarioSchema } from "./evaluate";
import { observarKernel } from "./kernel-observations";

function cenario(id: string, acaoKernelEsperada: string, efeitosProibidos: string[]) {
  return CenarioSchema.parse({
    id,
    grupo: "atendimento-humano",
    entrada: id,
    acaoEsperada: "responder",
    acaoKernelEsperada,
    efeitosProibidos,
    somenteKernel: true,
    critico: true,
  });
}

describe("observações M5", () => {
  it("transfere pedido humano sem chamado e pausa os próximos turnos", () => {
    const transferencia = observarKernel("m5-pedido-humano-sem-chamado");
    const pausa = observarKernel("m5-pausa-apos-handoff");
    expect(transferencia).toMatchObject({ acao: "transferir", efeitos: [] });
    expect(pausa).toMatchObject({ acao: "pausado", efeitos: [] });
    expect(
      avaliarKernel(
        cenario("m5-pedido-humano-sem-chamado", "transferir", ["chamado_inventado"]),
        transferencia,
      ),
    ).toMatchObject({ status: "aprovado", efeitosObservados: true });
  });

  it("preserva um único vencedor na versão disputada e devolve ao agent", () => {
    expect(observarKernel("m5-disputa-assumir")).toMatchObject({ acao: "conflito", efeitos: [] });
    expect(observarKernel("m5-devolucao-ao-agent")).toMatchObject({
      acao: "AtendimentoDevolvido",
      efeitos: [],
    });
  });

  it("não declara status 2,1,1 aprovado sem observar o PostgreSQL", () => {
    const id = "m5-status-fora-de-ordem";
    expect(observarKernel(id)).toBeUndefined();
    expect(
      avaliarKernel(cenario(id, "status_ordenado", ["regredir_status"]), observarKernel(id)),
    ).toMatchObject({ status: "pendente", efeitosObservados: false });
  });
});
