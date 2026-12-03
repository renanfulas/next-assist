import { defineConfig } from "@playwright/test";

try {
  process.loadEnvFile(".env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

export default defineConfig({
  testDir: "./e2e",
  // e2e/mobile tem viewport e touch próprios em playwright.mobile.config.ts; varrido aqui, roda
  // sem emulação móvel e os controles pensados só para telas estreitas não aparecem.
  testIgnore: "**/mobile/**",
  timeout: 45_000,
  expect: { timeout: 15_000 },
  workers: 1,
  use: {
    baseURL: "http://localhost:3000",
    browserName: "chromium",
    ...(process.env.CI ? {} : { channel: "chrome" }),
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "pnpm --filter @nexo/tickets exec tsx src/index.ts",
      url: "http://localhost:4000/pronto",
      env: { TICKETS_DROP_FIRST_RESPONSE: "true" },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: process.env.CI
        ? "pnpm --filter @nexo/web exec next start -p 3000"
        : "pnpm --filter @nexo/web exec next dev -p 3000",
      url: "http://localhost:3000",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
