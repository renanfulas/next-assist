import { spawn } from "node:child_process";
import { setTimeout } from "node:timers/promises";
const compose = process.platform === "win32" ? "docker.exe" : "docker";

async function command(args) {
  const child = spawn(compose, args, { stdio: "inherit", shell: false });
  const exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  if (exitCode !== 0) throw new Error(`docker compose ${args.join(" ")} falhou`);
}

await command(["compose", "up", "-d", "postgres"]);

const deadline = Date.now() + 60_000;
while (Date.now() < deadline) {
  const result = spawn(
    compose,
    [
      "compose",
      "exec",
      "-T",
      "postgres",
      "pg_isready",
      "-U",
      process.env.POSTGRES_USER ?? "nexo_admin",
    ],
    { stdio: "ignore", shell: false },
  );
  const exitCode = await new Promise((resolve) => result.once("close", resolve));
  if (exitCode === 0) {
    console.log("PostgreSQL pronto. Os bancos de aplicação são inicializados no primeiro start.");
    process.exit(0);
  }
  await setTimeout(1_000);
}

throw new Error("PostgreSQL não ficou pronto em 60 segundos.");
