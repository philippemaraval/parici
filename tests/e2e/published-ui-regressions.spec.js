const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
});

const installPages = [
  "/collect.html",
  "/collect.html?panel=collection",
  "/arbre-rangs.html",
  "/",
];
for (const mode of ["standalone", "ios"]) {
  test(`installed ${mode} hides every installation prompt across pages`, async ({
    page,
  }) => {
    await page.addInitScript((mode) => {
      if (mode === "ios")
        Object.defineProperty(navigator, "standalone", {
          configurable: true,
          value: true,
        });
      else {
        const match = window.matchMedia.bind(window);
        window.matchMedia = (query) => {
          const result = match(query);
          if (query === "(display-mode: standalone)")
            Object.defineProperty(result, "matches", { value: true });
          return result;
        };
      }
    }, mode);
    for (const route of installPages) {
      await page.goto(route);
      await page.waitForFunction(
        () => document.documentElement.dataset.experienceReady === "true",
      );
      await expect(page.locator("#install-sticky-btn")).toBeAttached();
      await page.evaluate(() =>
        window.dispatchEvent(
          new Event("beforeinstallprompt", { cancelable: true }),
        ),
      );
      for (const id of [
        "install-sticky-btn",
        "install-banner",
        "install-ios-sheet",
      ])
        await expect(page.locator("#" + id)).toBeHidden();
    }
  });
}

test("appinstalled hides the prompt immediately and remembers it after navigation", async ({
  page,
}) => {
  await page.goto("/collect.html");
  await expect(page.locator("#install-sticky-btn")).toBeAttached();
  await page.evaluate(() =>
    window.dispatchEvent(
      new Event("beforeinstallprompt", { cancelable: true }),
    ),
  );
  await expect(page.locator("#install-sticky-btn")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(page.locator("#install-sticky-btn")).toBeHidden();
  for (const route of installPages) {
    await page.goto(route);
    await expect(page.locator("#install-sticky-btn")).toBeAttached();
    await page.evaluate(() =>
      window.dispatchEvent(
        new Event("beforeinstallprompt", { cancelable: true }),
      ),
    );
    await expect(page.locator("#install-sticky-btn")).toBeHidden();
  }
});

for (const copies of [0, 123456]) {
  test(`Collect and Daily profile metrics share their layout (${copies} copies)`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("camino_auth_token", "profile-fixture");
      localStorage.setItem(
        "camino_paris_user",
        JSON.stringify({ id: 1, username: "Profil", avatar: "👤" }),
      );
    });
    await page.route("**/api/profile", (route) =>
      route.fulfill({
        json: {
          id: 1,
          username: "Profil",
          avatar: "👤",
          role: "player",
          scores: [],
          stats: {},
          daily: {
            total_days: 3,
            successes: 2,
            avg_attempts: 2.5,
            attempts: [],
            current_streak: 2,
            max_streak: 3,
          },
          collect: {
            attempts: 20,
            success_rate: copies ? 75 : null,
            active_unique_cards: copies ? 5432 : 0,
            active_card_count: 5674,
            total_copies: copies,
            progress: copies ? 95.7 : 0,
            albums: [],
            badges: [],
          },
        },
      }),
    );
    await page.route("**/api/collect/profile-visibility", (route) =>
      route.fulfill({ json: { public: false } }),
    );
    await page.goto("/?view=profile#profile");
    const daily = page.locator(
      ".profile-daily-summary:not(.profile-collect-summary):not(.profile-general-summary) .profile-daily-metrics",
    );
    const collect = page.locator(
      ".profile-collect-summary .profile-daily-metrics",
    );
    await expect(collect).toBeVisible();
    await expect(collect.locator(":scope > span")).toHaveCount(3);
    await expect(collect).toContainText(`${copies}`);
    await expect(collect).toContainText("20 parties");
    await expect(
      page.locator(".profile-collect-summary .profile-stats-grid"),
    ).toHaveCount(0);
    const general = page.locator(
      ".profile-general-summary .profile-daily-metrics",
    );
    await expect(general).toBeVisible();
    const toggle = page.locator("#profile-badges-toggle");
    const previewCount = await page
      .locator("#profile-badges .profile-badge:visible")
      .count();
    await toggle.click();
    const labels = await page
      .locator("#profile-badges .profile-badge")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-label")),
      );
    expect(new Set(labels).size).toBe(labels.length);
    await expect(
      page.locator("#profile-badges .profile-badge:visible"),
    ).toHaveCount(labels.length);
    await expect(
      page.locator(".profile-rewards .profile-badges-grid"),
    ).toHaveCount(1);
    await toggle.click();
    await expect(
      page.locator("#profile-badges .profile-badge:visible"),
    ).toHaveCount(previewCount);
    await expect(toggle).toHaveText(/^Tous mes badges/);
    const pencil = page.locator(".approved-avatar-edit");
    expect(
      await pencil.evaluate((node) => getComputedStyle(node).backgroundColor),
    ).not.toBe(
      await pencil
        .locator("svg")
        .evaluate((node) => getComputedStyle(node).stroke),
    );
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const grid of [general, daily, collect]) {
        await expect(grid).toHaveCSS("display", "grid");
        expect(
          (
            await grid.evaluate(
              (node) => getComputedStyle(node).gridTemplateColumns,
            )
          ).split(" "),
        ).toHaveLength(3);
      }
      expect(
        await collect
          .locator("strong")
          .first()
          .evaluate((node) => getComputedStyle(node).fontSize),
      ).toBe(
        await daily
          .locator("strong")
          .first()
          .evaluate((node) => getComputedStyle(node).fontSize),
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width + 1);
    }
  });
}
