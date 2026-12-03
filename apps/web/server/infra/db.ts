import { Pool } from "pg";

let pool: Pool | undefined;
let lockPool: Pool | undefined;

export function getWebPool(): Pool {
  if (pool) return pool;
  const connectionString = process.env.WEB_DATABASE_URL;
  if (!connectionString) throw new Error("WEB_DATABASE_URL não configurada.");
  pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 30_000,
  });
  return pool;
}

export function getLockPool(): Pool {
  if (lockPool) return lockPool;
  const connectionString = process.env.WEB_DATABASE_URL;
  if (!connectionString) throw new Error("WEB_DATABASE_URL não configurada.");
  lockPool = new Pool({
    connectionString,
    max: 4,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 30_000,
  });
  return lockPool;
}
