import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { processarConversa } from "./processar";

try {
  process.loadEnvFile("../../.env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

describe.skipIf(!process.env.WEB_DATABASE_URL)("processamento concorrente", () => {
  it("não esgota o pool de consultas quando cinco conversas obtêm locks", async () => {
    const ids = Array.from({ length: 5 }, () => `sem-turnos-${randomUUID()}`);
    await expect(Promise.all(ids.map((id) => processarConversa(id)))).resolves.toHaveLength(5);
  }, 10_000);
});
