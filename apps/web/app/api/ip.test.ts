import { describe, expect, it } from "vitest";
import { ipDoCliente } from "./ip";

function requisicao(headers: Record<string, string>): Request {
  return new Request("http://localhost/api/sessao", { headers });
}

describe("ip do cliente", () => {
  it("usa o primeiro IP de X-Forwarded-For", () => {
    expect(ipDoCliente(requisicao({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe(
      "203.0.113.9",
    );
  });

  it("recorre a X-Real-IP sem X-Forwarded-For", () => {
    expect(ipDoCliente(requisicao({ "x-real-ip": "203.0.113.9" }))).toBe("203.0.113.9");
  });

  it("cai num valor fixo sem nenhum dos dois cabeçalhos", () => {
    expect(ipDoCliente(requisicao({}))).toBe("ip-desconhecido");
  });
});
