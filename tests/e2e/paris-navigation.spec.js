const path = require("node:path");
const { test, expect } = require("@playwright/test");

// The mock server serves a map stub to service workers without e2eMap.
// Keep the real Leaflet bootstrap on every navigation and reload.
test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.route("**/assets/map-dependencies.*.js", (route) =>
    route.fulfill({
      path: path.join(
        __dirname,
        "../../dist/assets",
        path.basename(new URL(route.request().url()).pathname),
      ),
      contentType: "text/javascript",
    }),
  );
});

test("Jouer, Collection, Profil et les lieux parisiens", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/");
  const nav = page.locator("nav.site-nav");
  await expect(nav.locator("a")).toHaveText(["Jouer", "Collection", "Profil"]);
  const checkLayout = async () => {
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
    const rect = await nav.boundingBox();
    if (page.viewportSize().width <= 900)
      expect(
        Math.abs(rect.y + rect.height - page.viewportSize().height),
      ).toBeLessThan(2);
  };
  await checkLayout();

  await page.locator(".mobile-mode-card--camino").click();
  await expect(page).toHaveURL(/view=camino/);

  await expect(page.locator("#map-status")).toHaveText("Carte OK", {
    timeout: 30000,
  });
  await page.locator(".approved-setup .approved-modify").click();
  const setup = page.locator("dialog.approved-setup-dialog");
  await expect(setup).toBeVisible();
  for (const zone of [
    "arrondissement",
    "stations-metro",
    "lignes-transports-idf",
    "arrondissements-ville",
    "monuments",
    "ville",
    "rues-celebres",
    "rues-principales",
  ])
    await expect(setup.locator('[data-value="' + zone + '"]')).toBeVisible();

  await setup.locator('[data-value="arrondissement"]').click();
  await expect(setup.locator(".approved-setup-choices button")).toHaveCount(
    20,
    { timeout: 20000 },
  );
  await setup.locator(".approved-setup-choices button").last().click();
  await setup.locator('[data-value="lecture"]').click();
  await expect(page.locator("#mode-select")).toHaveValue("arrondissement");
  await expect(page.locator("#game-mode-select")).toHaveValue("lecture");
  const selected = await page.locator("#arrondissement-select").inputValue();
  expect(selected).toMatch(/20/);
  await page.reload();
  await expect(page.locator("#arrondissement-select")).toHaveValue(selected, {
    timeout: 30000,
  });

  await expect(page.locator(".approved-setup-title")).toHaveText(
    selected + " · Lecture",
  );
  await checkLayout();
  await nav.getByText("Profil").click();
  await expect(page.locator("#profile")).toBeVisible();
  await nav.getByText("Collection").click();
  await expect(page).toHaveURL(/collect.html\?panel=collection/);
  await checkLayout();
  expect(errors).toEqual([]);
});

test("Une partie de métro se reprend sur la même station après rechargement", async ({
  page,
}) => {
  await page.goto("/?view=camino&e2eMap=1");
  await expect(page.locator("#map-status")).toHaveText("Carte OK", {
    timeout: 30000,
  });
  await page.locator(".approved-modify").click();
  await page
    .locator('.approved-setup-dialog [data-value="stations-metro"]')
    .click();
  await page.locator('.approved-setup-dialog [data-value="classique"]').click();
  await page.locator("#restart-btn").click();
  await expect(page.locator("body")).toHaveClass(/session-running/);
  const target = await page.locator("#target-street").innerText();
  expect(target).not.toBe("—");
  await page.reload();
  await expect(page.locator("#restart-btn")).toHaveText("Reprendre la partie", {
    timeout: 20000,
  });
  await page.locator("#restart-btn").click();
  await expect(page.locator("body")).toHaveClass(/session-running/);
  await expect(page.locator("#target-street")).toHaveText(target);
});
