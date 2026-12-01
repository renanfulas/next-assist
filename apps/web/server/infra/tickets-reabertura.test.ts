import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import type { Operacao } from "@nexo/shared";
import { executarOperacao } from "./tickets";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("envia reabertura ao legado com dono da operação e a mesma chave idempotente", async () => {
  vi.stubEnv("TICKETS_SERVICE_TOKEN", "token-de-teste");
  const operacao: Operacao = {
    operacaoId: randomUUID(),
    conversaId: "conversa-carla",
    rascunhoId: "rascunho-1",
    revisao: 1,
    sequencia: null,
    tipo: "reabrir_chamado",
    donoId: "carla",
    payload: { numeroChamado: "INC-20150", motivo: "O acesso voltou a falhar." },
  };
  const chamado = {
    numero: "INC-20150",
    tipo: "INC",
    donoId: "carla",
    titulo: "Acesso SAP",
    descricao: "Bloqueio",
    categoria: "Acesso",
    prioridade: "media",
    afetados: "pessoa",
    status: "aberto",
    abertoEm: "2026-11-20T12:00:00.000Z",
    atualizadoEm: "2026-11-30T12:00:00.000Z",
    resolvidoEm: null,
    prazoRespostaEm: null,
  };
  const chamada = vi.fn(async (_url: URL, _init: RequestInit) =>
    Response.json({
      recibo: {
        operacaoId: operacao.operacaoId,
        resultado: "aplicada",
        numeroChamado: chamado.numero,
      },
      chamado,
    }),
  );
  vi.stubGlobal("fetch", chamada);
  expect(await executarOperacao(operacao)).toMatchObject({
    operacaoId: operacao.operacaoId,
    numeroChamado: chamado.numero,
  });
  expect(chamada).toHaveBeenCalledTimes(1);
  const [url, init] = chamada.mock.calls[0]!;
  expect(String(url)).toContain("/chamados/INC-20150/reabrir?dono=carla");
  const headers = new Headers(init.headers);
  expect(headers.get("Idempotency-Key")).toBe(operacao.operacaoId);
  expect(headers.get("X-Service-Token")).toBe("token-de-teste");
  expect(JSON.parse(String(init.body))).toEqual({ motivo: "O acesso voltou a falhar." });
});
