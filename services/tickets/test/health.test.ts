import { describe, expect, it } from "vitest";
import app from "../src/app.js";

describe("serviço de chamados", () => {
  it("expõe uma verificação de saúde", async () => {
    const response = await app.request("/saude");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ estado: "online" });
  });
});
