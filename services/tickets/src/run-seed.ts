import pg from "pg";
import { seedChamados } from "./seed.js";

try {
  process.loadEnvFile("../../.env");
} catch (error) {
  if (error instanceof Error && "code" in error && error.code !== "ENOENT") throw error;
}

const connectionString = process.env.TICKETS_DATABASE_URL;
if (!connectionString) throw new Error("TICKETS_DATABASE_URL é obrigatória.");
const pool = new pg.Pool({ connectionString, max: 2 });
try {
  await seedChamados(pool);
  console.log("Seed relativo de Bruno aplicado.");
} finally {
  await pool.end();
}
