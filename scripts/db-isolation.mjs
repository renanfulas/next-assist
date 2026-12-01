import pg from "pg";

try {
  process.loadEnvFile(".env");
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

const { WEB_DATABASE_URL, TICKETS_DATABASE_URL } = process.env;
if (!WEB_DATABASE_URL || !TICKETS_DATABASE_URL)
  throw new Error("Conexões dos dois serviços ausentes.");
const alternatePort = process.argv[2];

function url(base, database) {
  const value = new URL(base);
  value.pathname = `/${database}`;
  if (alternatePort) value.port = alternatePort;
  return value.toString();
}

async function canConnect(connectionString) {
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    await client.query("SELECT 1");
    return true;
  } catch (error) {
    if (error?.code === "42501") return false;
    throw new Error("Falha inesperada ao testar isolamento do banco.", { cause: error });
  } finally {
    await client.end().catch(() => undefined);
  }
}

const checks = [
  ["web→atendimento", url(WEB_DATABASE_URL, "nexo_atendimento"), true],
  ["web→chamados", url(WEB_DATABASE_URL, "nexo_chamados"), false],
  ["tickets→chamados", url(TICKETS_DATABASE_URL, "nexo_chamados"), true],
  ["tickets→atendimento", url(TICKETS_DATABASE_URL, "nexo_atendimento"), false],
];

for (const [name, connectionString, expected] of checks) {
  const actual = await canConnect(connectionString);
  if (actual !== expected) throw new Error(`Isolamento inválido: ${name}`);
  console.log(`${name}: ${actual ? "permitido" : "negado"}`);
}
