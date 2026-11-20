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

  test("signed out, the profile invites the visitor to sign in", async ({ page }) => {
    await page.goto("/profile");
    await expect(page.getByText("Sign in to continue")).toBeVisible();
    // Settings that need no account are still offered.
    await expect(page.getByText("Language")).toBeVisible();
  });

  test("the sign-in screen offers e-mail sign-in and account creation", async ({ page }) => {
    await page.goto("/signin");
    await expect(page.getByText("Welcome back")).toBeVisible();
    await expect(page.getByLabel("E-mail address")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();
    await expect(page.getByRole("tab", { name: "Create account" })).toBeVisible();
    // Google, Apple and the demo appear only where the deployment has them switched on.
  });
});
