import { serve } from "@hono/node-server";
import pg from "pg";
import { createApp } from "./app.js";
import { verificarBanco } from "./repository.js";

try {
  process.loadEnvFile("../../.env");
} catch (error) {
  if (error instanceof Error && "code" in error && error.code !== "ENOENT") throw error;
}

const connectionString = process.env.TICKETS_DATABASE_URL;
const serviceToken = process.env.TICKETS_SERVICE_TOKEN;
if (!connectionString || !serviceToken)
  throw new Error("TICKETS_DATABASE_URL e TICKETS_SERVICE_TOKEN são obrigatórias.");

const pool = new pg.Pool({ connectionString, max: 10 });
try {
  await verificarBanco(pool);
} catch {
  await pool.end();
  throw new Error("Banco de chamados indisponível ou migração pendente.");
}

const port = Number(process.env.PORT ?? 4000);
let dropFirstResponse = process.env.TICKETS_DROP_FIRST_RESPONSE === "true";
const app = createApp({
  pool,
  serviceToken,
  failReads: process.env.TICKETS_FAIL_READS === "true",
  failSyncStatus: process.env.TICKETS_FAIL_SYNC_STATUS === "true",
  afterCreateCommit: async () => {
    if (dropFirstResponse) {
      dropFirstResponse = false;
      throw new Error("Recibo perdido após commit para demonstração.");
    }
  },
});
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Serviço de chamados disponível na porta ${info.port}`);
});
