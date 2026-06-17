import { test, expect } from "@playwright/test";

/**
 * Boot smoke — runs against the static web export and is robust to the backend
 * being up or down. The `/` route redirects to `/onboarding`, which renders a
 * brand splash (static tagline) while the content query is pending, then the
 * onboarding carousel (with a "Skip" control) once it resolves. Asserting either
 * proves the bundle boots end-to-end: React mounts, the theme + i18n + Expo
 * Router initialise, and the Convex client's socket connect doesn't throw.
 */
test.describe("app boot", () => {
  test("boots and mounts the app shell", async ({ page }) => {
    const fatal: string[] = [];
    page.on("pageerror", (e) => fatal.push(e.message));

    await page.goto("/");

    // React Native Web mounts into #root and paints content.
    const root = page.locator("#root");
    await expect(root).toBeAttached();
    await expect(root).not.toBeEmpty();
    await expect(page).toHaveTitle(/Travel Rescue/);

    // Either the splash tagline (no backend) or the onboarding carousel's Skip
    // control (backend up) is visible — one of the two always renders.
    const splashOrCarousel = page
      .getByText("Back on your feet in minutes.")
      .or(page.getByText("Skip", { exact: true }));
    await expect(splashOrCarousel.first()).toBeVisible();

    // Convex socket failures are handled (retried), never thrown — so no
    // uncaught exceptions should reach the page.
    expect(fatal, `uncaught page errors:\n${fatal.join("\n")}`).toHaveLength(0);
  });

  test("serves the SPA shell for a deep link", async ({ page }) => {
    const res = await page.goto("/settings");
    expect(res?.status() ?? 200).toBeLessThan(400);
    // React Native Web mounts into #root.
    await expect(page.locator("#root")).toBeAttached();
  });
});
