import { defineConfig } from "@playwright/test";

try {
  process.loadEnvFile(".env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

export default defineConfig({
  testDir: "./e2e/mobile",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  workers: 1,
  projects: [
    { name: "chromium-mobile", use: { browserName: "chromium" } },
    { name: "webkit-mobile", use: { browserName: "webkit" } },
  ],
  use: {
    baseURL: "http://localhost:3200",
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "pnpm --filter @nexo/web exec next dev --turbopack -p 3200",
      url: "http://localhost:3200/console?preview=1",
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
