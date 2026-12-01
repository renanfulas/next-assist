import { describe, expect, it } from "vitest";
import pg from "pg";
import { LIMITE_CORPO_BYTES } from "@nexo/shared";
import { createApp } from "../src/app.js";

describe("serviço de chamados", () => {
  it("expõe uma verificação de saúde", async () => {
    const pool = new pg.Pool();
    const app = createApp({ pool, serviceToken: "test-token" });
    const response = await app.request("/saude");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ estado: "online" });
    await pool.end();
  });

  it("recusa corpo acima do limite antes de tocar o banco", async () => {
    const pool = new pg.Pool();
    const app = createApp({ pool, serviceToken: "test-token" });
    const response = await app.request("/chamados", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Service-Token": "test-token",
        "Idempotency-Key": "d9428888-122b-4a37-bc26-cac52acbf220",
      },
      body: JSON.stringify({ descricao: "a".repeat(LIMITE_CORPO_BYTES) }),
    });
    expect(response.status).toBe(413);
    await pool.end();
  });
});
