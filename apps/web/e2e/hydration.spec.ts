import { expect, test } from "@playwright/test";

/**
 * The server runs in UTC with an English locale; most visitors do not. Any
 * time printed in the machine's own zone or locale then differs between the
 * server's HTML and the browser, which React reports as error #418.
 */
test.use({ locale: "de-DE", timezoneId: "Europe/Berlin" });

test("a visitor in another time zone and language gets the same page the server sent", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()}: ${error.message}`));

  await page.goto("/");
  const chart = await page.getByRole("link", { name: "Inspect the full chart" }).getAttribute("href");
  const alert = await page.getByRole("link", { name: "See the alert and its rule" }).getAttribute("href");

  for (const path of ["/alerts", "/deployments", alert!, chart!]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/\d{4}, \d{2}:\d{2} UTC/).first()).toBeVisible();
    await page.waitForLoadState("load");
    await page.waitForTimeout(300);
  }
  expect(errors).toEqual([]);
});
