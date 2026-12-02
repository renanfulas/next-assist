import { describe, expect, it } from "vitest";
import { origemPermitida } from "./origem";

function requisicao(headers: Record<string, string>): Request {
  return new Request("http://nexo.exemplo.com.br/api/entradas", {
    method: "POST",
    headers,
  });
}

describe("checagem de origem (CSRF)", () => {
  it("deixa passar sem o cabeçalho Origin", () => {
    expect(origemPermitida(requisicao({ host: "nexo.exemplo.com.br" }))).toBeNull();
  });

  it("deixa passar quando a Origin bate com o Host, mesmo com protocolo diferente", () => {
    const request = requisicao({
      host: "nexo.exemplo.com.br",
      origin: "http://nexo.exemplo.com.br",
    });
    expect(origemPermitida(request)).toBeNull();
  });

  it("recusa quando a Origin aponta para outro host", () => {
    const request = requisicao({
      host: "nexo.exemplo.com.br",
      origin: "https://atacante.exemplo",
    });
    const resposta = origemPermitida(request);
    expect(resposta).not.toBeNull();
    expect(resposta?.status).toBe(403);
  });

  it("recusa um formulário text/plain cross-site: a Origin não mente sobre o host de quem envia", () => {
    const request = requisicao({
      host: "nexo.exemplo.com.br",
      origin: "http://pagina-maliciosa.exemplo",
    });
    expect(origemPermitida(request)?.status).toBe(403);
  });

  it("recusa Origin malformada", () => {
    const request = requisicao({ host: "nexo.exemplo.com.br", origin: "não-é-uma-url" });
    expect(origemPermitida(request)?.status).toBe(403);
  });
});
