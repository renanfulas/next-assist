import { describe, expect, it } from "vitest";
import pg from "pg";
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
});
