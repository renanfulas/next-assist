import { expect, it } from "vitest";
import { fixtureDeChat, fixtureDeConsulta } from "./chat-fixtures.js";
import { ChatSnapshotSchema, lerEventoSnapshot } from "./live-client.js";

it("aceita o snapshot completo e rejeita mensagem sem autoria", () => {
  const snapshot = fixtureDeChat();
  expect(ChatSnapshotSchema.parse(snapshot).conversaId).toBe("conversa-bruno");
  const invalido = { ...snapshot, mensagens: [{ id: "m", texto: "sem autor" }] };
  expect(ChatSnapshotSchema.safeParse(invalido).success).toBe(false);
});

it("valida o snapshot recebido por SSE", () => {
  const snapshot = fixtureDeChat("recibo");
  expect(lerEventoSnapshot(JSON.stringify(snapshot)).rascunho?.numeroChamado).toBe("INC-20311");
});

it("preserva evidências e progresso transmitidos pelo servidor", () => {
  const snapshot = fixtureDeChat("vazio");
  const decisao = {
    turnoId: "turno-1",
    resumo: "VPN indisponível",
    consultou: [],
    descartes: [],
    proposta: "responder",
    autorizacao: "rascunho",
    regras: [],
    correcoes: [],
    confianca: 0.8,
    operacoes: [],
    recibos: [],
    versoes: { contrato: "1", regras: "v1", prompt: "v1", modelo: "teste" },
    seguranca: { valor: 0.6, componentes: [{ rotulo: "dado incerto", delta: -0.2 }] },
    contrafactuais: [{ se: "a equipe inteira estivesse parada", entao: "prioridade Crítica" }],
    evidencias: [
      { mensagemId: "cliente-1", campo: "sistema", trecho: "Windows 11", verificada: true },
    ],
  };
  const comDados = {
    ...snapshot,
    progressoAtual: ["consultando chamados"],
    mensagens: [
      { id: "1", autor: "funcionario", clienteId: "cliente-1", texto: "Windows 11" },
      { id: "2", autor: "assistente", texto: "Vou ajudar.", decisao },
    ],
  };
  const recebido = lerEventoSnapshot(JSON.stringify(comDados));
  expect(recebido.progressoAtual).toEqual(["consultando chamados"]);
  expect(recebido.mensagens[0]?.clienteId).toBe("cliente-1");
  expect(recebido.mensagens[1]?.decisao?.evidencias?.[0]?.verificada).toBe(true);
  expect(
    ChatSnapshotSchema.safeParse({
      ...comDados,
      mensagens: [
        {
          ...comDados.mensagens[1],
          decisao: { ...decisao, evidencias: [{ ...decisao.evidencias[0], verificada: "sim" }] },
        },
      ],
    }).success,
  ).toBe(false);
});

it("valida chamado selecionado, prazo original e origem do cache no SSE", () => {
  const snapshot = fixtureDeConsulta("selecionado");
  const recebido = lerEventoSnapshot(JSON.stringify(snapshot));
  expect(recebido.chamadoSelecionado?.vencido).toBe(true);
  expect(recebido.chamadoSelecionado?.prazoOriginalTexto).toBe("19 out, 14:20");
  expect(recebido.transferencia?.nivel).toBe("N2");
  expect(lerEventoSnapshot(JSON.stringify(fixtureDeConsulta("cache"))).consulta?.origem).toBe(
    "cache",
  );
  expect(
    ChatSnapshotSchema.safeParse({
      ...snapshot,
      chamadoSelecionado: { ...snapshot.chamadoSelecionado, vencido: "sim" },
    }).success,
  ).toBe(false);
});
