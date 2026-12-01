import pg from "pg";

try { process.loadEnvFile(".env"); }
catch (error) { if (error?.code !== "ENOENT") throw error; }

const urls = [
  process.env.WEB_DATABASE_URL,
  process.env.TICKETS_DATABASE_URL,
];

for (const connectionString of urls) {
  if (!connectionString) {
    throw new Error("Defina WEB_DATABASE_URL e TICKETS_DATABASE_URL no .env");
  }
}

const deadline = Date.now() + 60_000;
let lastError;

while (Date.now() < deadline) {
  try {
    for (const connectionString of urls) {
      const client = new pg.Client({ connectionString });
      await client.connect();
      await client.query("SELECT 1");
      await client.end();
    }
    process.exit(0);
  } catch (error) {
    lastError = error;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
}

console.error("PostgreSQL não ficou pronto em 60 segundos.", lastError);
process.exit(1);
