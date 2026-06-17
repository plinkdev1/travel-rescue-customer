import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright e2e for the customer web export. The harness serves the static
 * `dist/` (see `serve.mjs`) and drives it with a mobile Chromium profile — the
 * same surface the screenshot scripts capture.
 *
 *   pnpm test:e2e                 # boot smoke (no backend needed)
 *   E2E_CONVEX_URL=… pnpm test:e2e  # + data-driven funnel against a seeded backend
 *
 * `funnel.spec.ts` auto-skips when no backend is reachable, so CI stays green
 * without one. Requires the export to exist (`pnpm --filter @rebound/customer build`)
 * and Chromium installed (`pnpm exec playwright install chromium`).
 */
const PORT = Number(process.env.E2E_PORT ?? 4310);
const baseURL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.ts/,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    ignoreHTTPSErrors: true,
    trace: "on-first-retry",
    // --no-sandbox: required to launch Chromium in the CI/dev container.
    launchOptions: { args: ["--no-sandbox", "--ignore-certificate-errors"] },
  },
  projects: [{ name: "mobile-chromium", use: { ...devices["Pixel 5"] } }],
  webServer: {
    command: "node serve.mjs",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
    env: { E2E_PORT: String(PORT) },
  },
});
