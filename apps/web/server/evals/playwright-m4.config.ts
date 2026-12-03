import { defineConfig } from "@playwright/test";

try {
  process.loadEnvFile(".env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

export default defineConfig({
  testDir: ".",
  testMatch: "**/m4-consulta-degradada.pw.ts",
  timeout: 60_000,
  expect: { timeout: 20_000 },
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3103",
    browserName: "chromium",
    ...(process.env.CI ? {} : { channel: "chrome" }),
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "pnpm --filter @nexo/tickets exec tsx src/index.ts",
      url: "http://127.0.0.1:4103/pronto",
      env: { PORT: "4103" },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: "pnpm --filter @nexo/web exec tsx server/evals/legacy-proxy.ts",
      url: "http://127.0.0.1:4104/__health",
      env: { PROXY_PORT: "4104", LEGACY_TARGET: "http://127.0.0.1:4103" },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: process.env.CI
        ? "pnpm --filter @nexo/web exec next start -p 3103"
        : "pnpm --filter @nexo/web exec next dev -p 3103",
      url: "http://127.0.0.1:3103",
      env: { TICKETS_BASE_URL: "http://127.0.0.1:4104", TICKETS_CACHE_TTL_MS: "1000" },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
