import { expect, test } from "@playwright/test";

/**
 * The primary journey from docs/spec/02-user-journeys.md, walked against
 * the deterministic seed (apps/api/src/infra/db/seed.ts): payments-api's
 * error_rate_pct spikes in production ~6h ago, a few minutes after a
 * v2.14.0 deploy, and that spike is what produces the one open
 * (acknowledged) alert.
 * Requires the seed to have run — see playwright.config.ts.
 */
test("dashboard → service → metric chart → deployment correlation → alert detail", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Fleet overview" })).toBeVisible();
  await page.getByRole("link", { name: "Payments API" }).click();

  await expect(page.getByRole("heading", { name: "Payments API" })).toBeVisible();
  await page.getByRole("listitem").filter({ hasText: "Error rate" }).getByRole("link", { name: "production" }).click();

  await expect(page).toHaveURL(/\/services\/.+\/metrics\/.+\?environment=production/);
  await expect(page.getByRole("heading", { name: "Error rate" })).toBeVisible();

  // The alert rule that will fire from this spike (gt 5%, seed.ts) overlaid
  // as a threshold line — and stated as text, per
  // docs/spec/11-accessibility.md ("never conveyed only by a canvas line").
  await expect(page.getByText("Alert limit:")).toBeVisible();

  // The deployment marker is drawn on canvas; this list is the same data
  // as accessible text (docs/spec/11-accessibility.md, "Metric chart").
  await expect(page.getByRole("heading", { name: "Deployments in this window" })).toBeVisible();
  await expect(page.getByText("v2.14.0")).toBeVisible();

  await page.getByRole("link", { name: "Alerts" }).click();
  await expect(page).toHaveURL("/alerts");

  await page
    .getByRole("table")
    .getByRole("row")
    .filter({ hasText: "Payments API" })
    .getByRole("link", { name: "Payments API" })
    .click();

  await expect(page).toHaveURL(/\/alerts\/.+/);
  await expect(page.getByRole("heading", { name: "Error rate" })).toBeVisible();
  // Scoped to the page header: "Acknowledged at" in the details list
  // would otherwise also match.
  await expect(page.getByRole("main").locator("header").getByText("Acknowledged")).toBeVisible();
  await expect(page.getByText("Error rate above 5% for 3 minutes")).toBeVisible();
});

test("a first-time visitor gets the answer on the landing page, and can replay it", async ({ page }) => {
  await page.goto("/");
  const story = page.getByRole("region", { name: "Payments API started failing 4 minutes after v2.14.0 shipped" });
  await expect(story).toBeVisible();

  await story.getByRole("button", { name: "Replay the incident" }).click();
  await expect(story.getByText("past the limit")).toBeVisible();
  await expect(story.getByRole("button", { name: "Replay the incident" })).toBeVisible({ timeout: 20_000 });

  await story.getByRole("link", { name: "Inspect the full chart" }).click();
  await expect(page.getByRole("heading", { name: "Error rate" })).toBeVisible();
  await expect(page.getByText("v2.14.0")).toBeVisible();
});

test("a visitor can ship a bad release and roll it back", async ({ page }) => {
  await page.goto("/");
  const drill = page.getByRole("region", { name: "Break it yourself" });
  await drill.getByRole("button", { name: "Ship a bad release" }).click();
  await drill.getByRole("button", { name: "Roll back to v2.14.3" }).click({ timeout: 15_000 });
  await expect(drill.getByText(/Checkout failed for \d+ minutes/)).toBeVisible({ timeout: 15_000 });
  await expect(drill.getByText("Rolled back to v2.14.3")).toBeVisible();
});
