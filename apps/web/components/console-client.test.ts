import { afterEach, expect, it, vi } from "vitest";
import { conversaExemplo, listaExemplo } from "./console-fixtures";
import { enviarComandoConsole, listarConsole } from "./console-client";
import { ChatSnapshotSchema } from "./live-client";

afterEach(() => vi.unstubAllGlobals());

it("exige versão na ação e preserva o estado atualizado devolvido pelo conflito", async () => {
  const requisicao = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          erro: { codigo: "VERSAO_CONFLITANTE", mensagem: "A conversa mudou." },
          conversa: {
            ...conversaExemplo,
            versao: 5,
            estado: "analista_atendendo",
            analistaResponsavel: "outro-analista",
          },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
  );
  vi.stubGlobal("fetch", requisicao);

  const resultado = await enviarComandoConsole("conversa-ana", {
    tipo: "assumir",
    versaoEsperada: 4,
  });
  expect(requisicao).toHaveBeenCalledWith(
    "/api/console/conversas/conversa-ana",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ tipo: "assumir", versaoEsperada: 4 }),
    }),
  );
  expect(resultado).toMatchObject({
    ok: false,
    mensagem: "A conversa mudou.",
    conversa: { versao: 5, analistaResponsavel: "outro-analista" },
  });
});

it("rejeita resposta de lista sem os campos necessários para transições seguras", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify({ conversas: [{ ...listaExemplo[0], versao: undefined }] }), {
          status: 200,
        }),
    ),
  );
  await expect(listarConsole("fila", "Ana")).rejects.toThrow();
});

it("aceita mensagens humanas e do sistema na projeção do funcionário", () => {
  const base = {
    conversaId: "c-1",
    funcionario: { nome: "Ana", email: "ana@nexo.local", iniciais: "AS" },
    rascunho: null,
    contagem: { usadas: 1, limite: 30 },
    assistenteOnline: true,
  };
  expect(
    ChatSnapshotSchema.safeParse({
      ...base,
      mensagens: [
        { id: "1", autor: "analista", texto: "Sou Rafael e assumi o atendimento." },
        { id: "2", autor: "sistema", texto: "Atendimento devolvido ao agent." },
      ],
    }).success,
  ).toBe(true);
});
