import { describe, expect, it } from "vitest";
import type { EstadoConversa } from "@nexo/shared";
import { decidir } from "../kernel/decidir";
import { redigirResposta } from "./respostas";

const estado: EstadoConversa = {
  conversaId: "c-1",
  versao: 1,
  estado: "agent",
  funcionarioId: "bruno",
  analistaResponsavel: null,
  rascunho: { id: "r-1", revisao: 2, campos: { titulo: "VPN 809" } },
};
const contexto = {
  donoId: "bruno",
  agora: new Date("2026-11-30T13:00:00Z"),
  prioridade: null,
  candidatos: [],
  calendario: { feriados: [] },
  operacaoId: "123e4567-e89b-42d3-a456-426614174000",
};
const clienteId = "123e4567-e89b-42d3-a456-426614174001";

describe("redação das respostas", () => {
  it("o kernel devolve código e dados, sem texto de interface", () => {
    const antiga = decidir(
      estado,
      { tipo: "cancelar_rascunho", conversaId: "c-1", clienteId, rascunhoId: "r-1", revisao: 1 },
      contexto,
    );
    expect(antiga.resposta).toEqual({ codigo: "rascunho_desatualizado" });
    const incompleta = decidir(
      estado,
      { tipo: "confirmar_rascunho", conversaId: "c-1", clienteId, rascunhoId: "r-1", revisao: 2 },
      contexto,
    );
    expect(incompleta.resposta).toMatchObject({ codigo: "campos_faltando_envio" });
  });

  it("redige a partir dos dados do código", () => {
    expect(redigirResposta({ codigo: "rascunho_desatualizado" })).toBe(
      "O rascunho mudou. Confira a revisão atual.",
    );
    expect(
      redigirResposta({ codigo: "campos_faltando", faltando: ["afetados", "prioridade"] }),
    ).toBe("Preciso esclarecer: afetados, prioridade.");
    expect(redigirResposta({ codigo: "afetados_registrados", faltando: [] })).toContain(
      "Confira a nova revisão",
    );
    expect(redigirResposta({ codigo: "destino_alterado", destino: "reabrir_chamado" })).toBe(
      "O destino deste pedido mudou. Revise a reabertura antes de confirmar.",
    );
    expect(redigirResposta({ codigo: "fora_de_ti", setor: "rh" })).toContain("time de RH");
    expect(
      redigirResposta({
        codigo: "atualizacao_preparada",
        destino: "criar_chamado",
        numeroChamado: "INC-1",
        janelaReaberturaDias: 7,
      }),
    ).toContain("O prazo de 7 dias para reabrir INC-1 terminou.");
  });
});
