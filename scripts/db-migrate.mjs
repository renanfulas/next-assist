import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";

try {
  process.loadEnvFile(".env");
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

const targets = [
  { url: process.env.WEB_DATABASE_URL, directory: "apps/web/migrations" },
  { url: process.env.TICKETS_DATABASE_URL, directory: "services/tickets/migrations" },
];
const alternatePort = process.argv[2];

for (const target of targets) {
  if (!target.url) throw new Error("WEB_DATABASE_URL e TICKETS_DATABASE_URL são obrigatórias.");
  const connectionUrl = new URL(target.url);
  if (alternatePort) connectionUrl.port = alternatePort;
  const client = new pg.Client({ connectionString: connectionUrl.toString() });
  await client.connect();
  try {
    await client.query(
      "CREATE TABLE IF NOT EXISTS _migrations (nome text PRIMARY KEY, aplicada_em timestamptz NOT NULL DEFAULT now())",
    );
    const files = (await readdir(target.directory)).filter((name) => name.endsWith(".sql")).sort();
    for (const file of files) {
      await client.query("BEGIN");
      try {
        const result = await client.query("SELECT 1 FROM _migrations WHERE nome = $1", [file]);
        if (result.rowCount === 0) {
          await client.query(await readFile(join(target.directory, file), "utf8"));
          await client.query("INSERT INTO _migrations(nome) VALUES ($1)", [file]);
          console.log(`Aplicada ${target.directory}/${file}`);
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}
