import { describe, expect, it } from "vitest";
import { lerCorpoJson } from "./corpo";

function requisicao(corpo: BodyInit, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/entradas", {
    method: "POST",
    body: corpo,
    headers,
    // Necessário para corpo em stream no fetch do Node.
    duplex: "half",
  } as RequestInit);
}

function stream(partes: string[]): ReadableStream<Uint8Array> {
  const codificador = new TextEncoder();
  return new ReadableStream({
    start(controle) {
      for (const parte of partes) controle.enqueue(codificador.encode(parte));
      controle.close();
    },
  });
}

describe("leitura do corpo com teto", () => {
  it("lê JSON dentro do limite", async () => {
    const lido = await lerCorpoJson(requisicao(JSON.stringify({ texto: "oi" })), undefined, 100);
    expect(lido).toEqual({ ok: true, valor: { texto: "oi" } });
  });

  it("recusa pelo Content-Length declarado com 413", async () => {
    const lido = await lerCorpoJson(requisicao("{}", { "content-length": "5000" }), undefined, 100);
    expect(lido.ok).toBe(false);
    if (!lido.ok) expect(lido.resposta.status).toBe(413);
  });

  it("recusa com 413 quando o corpo sem Content-Length passa do teto", async () => {
    const lido = await lerCorpoJson(
      requisicao(stream(['{"texto":"', "a".repeat(80), "a".repeat(80), '"}'])),
      undefined,
      100,
    );
    expect(lido.ok).toBe(false);
    if (!lido.ok) {
      expect(lido.resposta.status).toBe(413);
      expect(await lido.resposta.json()).toMatchObject({ erro: { codigo: "ENTRADA_GRANDE" } });
    }
  });

  it("recusa JSON inválido com 400 e a mensagem da rota", async () => {
    const lido = await lerCorpoJson(requisicao("{texto"), "Informe e-mail e senha.", 100);
    expect(lido.ok).toBe(false);
    if (!lido.ok) {
      expect(lido.resposta.status).toBe(400);
      expect(await lido.resposta.json()).toMatchObject({
        erro: { mensagem: "Informe e-mail e senha." },
      });
    }
  });
});
