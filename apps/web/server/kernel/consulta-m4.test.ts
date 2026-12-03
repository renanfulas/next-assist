import { describe, expect, it } from "vitest";
import type { Chamado, EstadoConversa } from "@nexo/shared";
import { redigirResposta } from "../redacao/respostas";
import { decidir, type ContextoKernel } from "./decidir";

const chamado: Chamado = {
  numero: "INC-20311",
  donoId: "ana",
  tipo: "INC",
  titulo: "Acesso ao sistema",
  descricao: "Acesso indisponível",
  categoria: "Acesso",
  prioridade: "alta",
  afetados: "pessoa",
  status: "aberto",
  abertoEm: "2026-11-26T13:00:00.000Z",
  atualizadoEm: "2026-11-26T13:00:00.000Z",
  resolvidoEm: null,
  prazoRespostaEm: "2026-11-26T17:00:00.000Z",
};
const estado: EstadoConversa = {
  conversaId: "conversa-ana",
  versao: 1,
  estado: "agent",
  funcionarioId: "ana",
  analistaResponsavel: null,
  rascunho: null,
};
const contexto: ContextoKernel = {
  donoId: "ana",
  agora: new Date("2026-11-30T13:00:00.000Z"),
  prioridade: null,
  candidatos: [chamado],
  calendario: { feriados: [] },
  chamadoSelecionado: chamado,
  consultaAtual: true,
  operacaoId: "123e4567-e89b-42d3-a456-426614174000",
};
const entrada = {
  tipo: "selecionar_chamado" as const,
  conversaId: estado.conversaId,
  clienteId: "123e4567-e89b-42d3-a456-426614174001",
  numeroChamado: chamado.numero,
};

describe("consulta e transferência M4", () => {
  it("encaminha chamado vencido para N2 e pausa o agent sem escrita no legado", () => {
    const decisao = decidir(estado, entrada, contexto);
    expect(decisao.acao).toBe("transferir");
    expect(decisao.estado.estado).toBe("aguardando_analista");
    expect(decisao.regras).toContain("transferencia.vencido");
    expect(decisao.operacao).toBeNull();
    expect(decidir(decisao.estado, entrada, contexto).acao).toBe("pausado");
  });

  it("não encaminha chamado ainda no prazo", () => {
    const decisao = decidir(estado, entrada, {
      ...contexto,
      chamadoSelecionado: { ...chamado, prazoRespostaEm: "2026-11-30T17:00:00.000Z" },
    });
    expect(decisao.acao).toBe("responder");
    expect(decisao.estado.estado).toBe("agent");
  });

  it("não transfere com cache antigo nem revela chamado de outro dono", () => {
    expect(decidir(estado, entrada, { ...contexto, consultaAtual: false }).acao).toBe("rejeitar");
    const alheio = decidir(estado, entrada, {
      ...contexto,
      chamadoSelecionado: { ...chamado, donoId: "bruno" },
    });
    expect(alheio.acao).toBe("rejeitar");
    expect(redigirResposta(alheio.resposta)).not.toContain(chamado.titulo);
  });

  it("não marca como vencido um prazo útil que atravessa um feriado configurado", () => {
    const semPrazoExplicito = {
      ...chamado,
      abertoEm: "2026-11-27T18:00:00.000Z",
      atualizadoEm: "2026-11-27T18:00:00.000Z",
      prazoRespostaEm: null,
    };
    const decisao = decidir(estado, entrada, {
      ...contexto,
      agora: new Date("2026-11-30T13:00:00.000Z"),
      chamadoSelecionado: semPrazoExplicito,
      calendario: { feriados: ["2026-11-30"] },
    });
    expect(decisao.acao).toBe("responder");
    expect(decisao.estado.estado).toBe("agent");
  });
});
