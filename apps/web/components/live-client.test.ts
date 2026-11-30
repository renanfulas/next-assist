import { expect, it } from "vitest";
import { fixtureDeChat } from "./chat-fixtures.js";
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
