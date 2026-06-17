import { test, expect } from "@playwright/test";

/**
 * Data-driven funnel — requires a **seeded Convex deployment** the export points
 * at (default `http://127.0.0.1:3210`; override with `E2E_CONVEX_URL`). It
 * auto-skips when the backend isn't reachable, so the suite stays green in CI
 * without one. To run it locally:
 *
 *   pnpm --filter @rebound/backend dev     # terminal 1 (CONVEX_AGENT_MODE=anonymous)
 *   pnpm --filter @rebound/backend seed    # terminal 2 (one-off)
 *   pnpm --filter @rebound/customer build  # (re)export against that backend
 *   pnpm test:e2e
 */
const BACKEND_URL = process.env.E2E_CONVEX_URL ?? "http://127.0.0.1:3210";

async function backendUp(): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1500);
    const res = await fetch(`${BACKEND_URL}/version`, { signal: ctrl.signal }).finally(() =>
      clearTimeout(timer),
    );
    return res.ok;
  } catch {
    return false;
  }
}

let up = false;
test.beforeAll(async () => {
  up = await backendUp();
});
test.beforeEach(() => {
  test.skip(!up, `no Convex backend reachable at ${BACKEND_URL} — funnel specs skipped`);
});

test.describe("customer funnel (seeded backend)", () => {
  test("home loads spots and the how-it-works section", async ({ page }) => {
    await page.goto("/home");
    // "{count} spots in {city}" from the seeded region (e.g. "12 spots in Lisbon").
    await expect(page.getByText(/spots in/i).first()).toBeVisible();
    await expect(page.getByText("How Travel Rescue works")).toBeVisible();
  });

  test("profile shows the wallet credit card", async ({ page }) => {
    await page.goto("/profile");
    await expect(page.getByText("Wallet credit")).toBeVisible();
  });

  test("sign-in screen offers the one-tap demo", async ({ page }) => {
    await page.goto("/signin");
    await expect(page.getByText("Continue as demo traveller")).toBeVisible();
  });
});
