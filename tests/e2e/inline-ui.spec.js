const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");
const root = path.resolve(__dirname, "../..");
const rows = Array.from({ length: 9 }, (_, index) => ({
  username: index === 6 ? "Controle" : `Joueur ${index + 1}`,
  avatar: "👤",
  rank: index + 1,
  position: index + 1,
  current_player: index === 6,
  high_score: 100 - index,
  unique_cards: 30 - index,
  owned_cards: 30 - index,
  active_unique_cards: 30 - index,
  total_copies: 40 - index,
}));
const albums = [
  "Monuments",
  "Métro",
  "Toutes les grandes voies historiques de Paris et des quartiers, leurs traverses et les avenues qui relient le centre aux collines, du bord de mer aux anciens villages et aux chemins du patrimoine",
].map((name, i) => ({
  name,
  slug: `album-${i}`,
  owned_active_card_count: 1,
  active_card_count: 10,
}));
const profile = {
  id: 1,
  username: "Controle",
  avatar: "👤",
  role: "player",
  scores: [],
  stats: {},
  cards: [],
  rarityLabels: {},
  collect: {
    unique_cards: 1,
    total_copies: 2,
    duplicates: 1,
    success_rate: 50,
    successes: 1,
    attempts: 2,
    active_unique_cards: 1,
    active_card_count: 10,
    badges: [],
    albums,
  },
};
const geo = {
  type: "FeatureCollection",
  features: [0, 1, 2].map((i) => ({
    type: "Feature",
    properties: { name: `Rue ${i}`, collect_entity_id: `street-${i}` },
    geometry: {
      type: "LineString",
      coordinates: [
        [2.35 + i * 0.005, 48.85],
        [2.35 + i * 0.005, 48.86],
      ],
    },
  })),
};
const collectSource = fs
  .readFileSync(path.join(root, "src/public/js/collect.js"), "utf8")
  .replace(
    "  initializeAuthenticatedPlay();",
    `
  window.collectUiTest = {
    ready: () => mapReady,
    select: id => markSelection(answerLayers.get(id)?.[0], id),
    center: () => selectionMarker?.getLatLng(),
  };
  initializeAuthenticatedPlay();`,
  );
const collectApp = esbuild.buildSync({
  stdin: {
    contents: collectSource,
    resolveDir: path.join(root, "src/public/js"),
  },
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
}).outputFiles[0].text;

async function fixtures(page) {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem("camino_auth_token", "fixture");
    localStorage.setItem(
      "camino_paris_user",
      JSON.stringify({
        id: 1,
        username: "Controle",
        avatar: "👤",
        authenticated: true,
      }),
    );
  });
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url()),
      p = url.pathname;
    let json = {};
    if (p === "/api/profile") json = profile;
    else if (p === "/api/health")
      json = { database: "ready", collectApiVersion: 5 };
    else if (p === "/api/session")
      json = { user: profile, authenticated: true };
    else if (p === "/api/leaderboards")
      json = Object.fromEntries(
        ["ville", "main", "rues-principales", "rues-celebres"].flatMap((zone) =>
          ["classique", "marathon", "chrono"].map((mode) => [
            `${zone}|${mode}`,
            rows,
          ]),
        ),
      );
    else if (p === "/api/collect/albums") json = { albums: [], badges: [] };
    else if (p === "/api/collect/leaderboard") json = rows;
    else if (p === "/api/collect/quota")
      json = {
        limit: 4,
        copies: 4,
        nextAvailableAt: new Date(Date.now() + 600000).toISOString(),
      };
    else if (p === "/api/collect/games/pending") json = { game: null };
    else if (p.startsWith("/api/collect/map/")) json = geo;
    else if (p.startsWith("/api/collect/profiles/")) json = profile;
    else if (p === "/api/collect/weekly-challenge/history")
      json = { weeks: [] };
    else if (p === "/api/site/notifications")
      json = { items: [], keys: [], unread: 0 };
    else if (p.startsWith("/api/daily/leaderboard")) json = [];
    return route.fulfill({ json });
  });
}
async function expand(page, section) {
  await expect(section.locator("tbody tr")).toHaveCount(4);
  const url = page.url();
  await section
    .getByRole("button", { name: "Voir le classement complet", exact: true })
    .click();
  await expect(section.locator("tbody tr")).toHaveCount(9);
  expect(page.url()).toBe(url);
  await expect(section).not.toContainText("undefined");
  await expect
    .poll(() =>
      section.locator("h3").evaluate((node) => {
        const header =
          document.querySelector(".site-shell-top") ||
          document.querySelector(".site-header");
        return (
          node.getBoundingClientRect().top >=
          header.getBoundingClientRect().bottom
        );
      }),
    )
    .toBe(true);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
}

test("Free and Collect expand rankings before and after play without opening a page", async ({
  page,
}) => {
  await fixtures(page);
  await page.addInitScript(() =>
    localStorage.setItem(
      "camino_free_configuration_v1",
      JSON.stringify({ zone: "ville", mode: "marathon", arrondissement: "" }),
    ),
  );
  await page.route(/\/assets\/map-dependencies\.[a-f0-9]+\.js$/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: fs.readFileSync(
        path.join(
          root,
          "dist",
          new URL(route.request().url()).pathname.slice(1),
        ),
        "utf8",
      ),
    }),
  );
  await page.route("**/api/game-sessions", (route) =>
    route.fulfill({
      json: {
        sessionId: "12121212-1212-4121-8121-121212121212",
        targets: route.request().postDataJSON().availableNames.slice(0, 20),
      },
    }),
  );
  await page.goto("/?view=camino");
  await expand(page, page.locator('.approved-preview[data-mode="free"]'));
  const free = page.locator('.approved-preview[data-mode="free"]');
  await free.getByRole("button", { name: "Réduire le classement" }).click();
  await expect(page.locator("#restart-btn")).toHaveCSS(
    "background-color",
    "rgb(18, 41, 122)",
  );
  await page.locator("#restart-btn").click();
  await expect(page.locator("#skip-btn")).toBeVisible({ timeout: 20000 });
  for (let i = 0; i < 3; i++) {
    await page.locator("#skip-btn").click();
    if (i < 2)
      await expect(
        page.locator(".approved-free-status svg.is-error"),
      ).toHaveCount(i + 1);
  }
  await expect(page.locator("#summary")).toBeVisible();
  await expand(page, free);
  await page.goto("/collect.html");
  await expect(page.locator("#collect-next")).toHaveCSS(
    "background-color",
    "rgb(196, 56, 50)",
  );
  const section = page.locator(".approved-collect-ranking-preview");
  await expect(section).toBeVisible();
  await expand(page, section);
  await section.getByRole("button", { name: "Réduire le classement" }).click();
  await expect(section.locator("tbody tr")).toHaveCount(4);
});

test("Notifications use Paris calendar dates and hide entries older than seven days", async ({
  page,
}) => {
  await fixtures(page);
  // Just after Paris midnight: yesterday is only one hour away.
  await page.clock.install({ time: new Date("2026-11-15T23:30:00Z") });
  const items = [0, 1, 4, 5, 7, 8, 30].map((age) => ({
    key: `day-${age}`,
    kind: "friend",
    title: `Notification ${age}`,
    detail: "Un message",
    url: "/?view=profile",
    createdAt: new Date(Date.UTC(2026, 10, 16 - age, 0)).toISOString(),
  }));
  items[1].createdAt = "2026-11-15T22:30:00Z";
  await page.route("**/api/site/notifications", (route) =>
    route.fulfill({
      json: { items, unread: items.length, keys: items.map((i) => i.key) },
    }),
  );
  await page.goto("/");
  await page.locator("#site-notification-bell").click();
  const list = page.locator("#site-notification-list");
  await expect(list.locator(".site-inbox-item")).toHaveCount(5);
  await expect(list.locator('[data-notification-key="day-0"] time')).toHaveText(
    "Aujourd’hui",
  );
  await expect(list.locator('[data-notification-key="day-1"] time')).toHaveText(
    "Il y a 1 jour",
  );
  await expect(list.locator('[data-notification-key="day-4"] time')).toHaveText(
    "Il y a 4 jours",
  );
  await expect(list.locator('[data-notification-key="day-5"] time')).toHaveText(
    /11\/11\/2026/,
  );
  await list
    .getByRole("button", { name: "Afficher plus", exact: true })
    .click();
  await expect(list.locator(".site-inbox-item")).toHaveCount(7);
  await expect(page.locator("#site-notifications")).toBeVisible();
  await expect(
    list.locator('[data-notification-key="day-30"] time'),
  ).toHaveText(/17\/10\/2026/);
});

test("Collect accepts a second click, retains the previous center, and expands after play", async ({
  page,
}) => {
  test.setTimeout(60000);
  await fixtures(page);
  await page.route(/\/assets\/collect\.[a-f0-9]+\.js$/, (route) =>
    route.fulfill({ contentType: "text/javascript", body: collectApp }),
  );
  await page.route(/\/assets\/map-dependencies\.[a-f0-9]+\.js$/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: fs.readFileSync(
        path.join(
          root,
          "dist",
          new URL(route.request().url()).pathname.slice(1),
        ),
        "utf8",
      ),
    }),
  );
  const card = {
    id: 1,
    name: "Rue 2",
    family: "street",
    rarity: "rare",
    sourceEntityId: "street-2",
    imageReference: "/apple-touch-icon.png",
  };
  await page.route("**/api/collect/games", (route) =>
    route.fulfill({
      json: {
        gameId: "23232323-2323-4232-8232-232323232323",
        card,
        quota: { limit: 4, copies: 0 },
        guesses: [],
        maxAttempts: 3,
      },
    }),
  );
  const sent = [],
    guesses = [];
  await page.route(
    "**/api/collect/games/23232323-2323-4232-8232-232323232323/answer",
    async (route) => {
      const answer = route.request().postDataJSON();
      sent.push(answer);
      guesses.push({
        answerEntityId: answer.answerEntityId,
        distanceMeters: 1000,
        direction: "nord",
        correct: false,
      });
      await route.fulfill({
        json: {
          stage: guesses.length < 3 ? "guess" : "result",
          correct: false,
          card,
          guesses: [...guesses],
          maxAttempts: 3,
          remainingAttempts: 3 - guesses.length,
          rewardGranted: false,
        },
      });
    },
  );
  await page.goto("/collect.html");
  await expect(page.locator(".approved-collect-ranking-preview")).toBeVisible();
  await page.locator("#collect-next").click();
  await expect
    .poll(() => page.evaluate(() => window.collectUiTest?.ready()), {
      timeout: 20000,
    })
    .toBe(true);
  await expect(page.locator(".approved-collect-ranking-preview")).toBeHidden();
  await page.evaluate(() => collectUiTest.select("street-0"));
  expect(sent).toHaveLength(0);
  await page.evaluate(() => collectUiTest.select("street-0"));
  await expect(page.locator("#collect-guess-history tbody tr")).toHaveCount(1);
  const firstCenter = await page.evaluate(() => collectUiTest.center());
  expect(firstCenter.lng).toBeCloseTo(2.35, 6);
  await page.evaluate(() => collectUiTest.select("street-0"));
  expect(sent).toHaveLength(1);
  await page.evaluate(() => collectUiTest.select("street-1"));
  expect(await page.evaluate(() => collectUiTest.center())).toEqual(
    firstCenter,
  );
  await page.locator("#approved-collect-confirm").click();
  await expect(page.locator("#collect-guess-history tbody tr")).toHaveCount(2);
  expect((await page.evaluate(() => collectUiTest.center())).lng).toBeCloseTo(
    2.355,
    6,
  );
  await page.evaluate(() => collectUiTest.select("street-2"));
  await page.evaluate(() => collectUiTest.select("street-2"));
  await expect(page.locator("body")).toHaveClass(/approved-collect-result/);
  await expand(page, page.locator(".approved-collect-ranking-preview"));
  const notice = page.locator("#collect-quota-notice");
  await expect(notice).toBeVisible();
  await expect(notice.locator(".collect-quota-next")).toContainText(
    /Prochaine attribution dans \d{2}:\d{2}\./,
  );
  await expect(notice.locator("[data-quota-countdown]")).toHaveCSS(
    "display",
    "inline",
  );
  const line = await notice.locator(".collect-quota-next").evaluate((node) => ({
    width: node.clientWidth,
    content: node.scrollWidth,
  }));
  expect(line.content).toBeLessThanOrEqual(line.width + 1);
  expect(sent.map((a) => a.answerEntityId)).toEqual([
    "street-0",
    "street-1",
    "street-2",
  ]);
});

test("Public Collect albums use two columns and long names span the row", async ({
  page,
}) => {
  await fixtures(page);
  await page.goto("/collect.html?profile=Controle");
  const grid = page.locator("#collect-public-albums");
  await expect(grid.locator("article")).toHaveCount(3);
  const boxes = await grid.locator("article").evaluateAll((nodes) =>
    nodes.map((node) => {
      const r = node.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width };
    }),
  );
  expect(boxes[0].y).toBeCloseTo(boxes[1].y, 0);
  expect(boxes[1].x).toBeGreaterThan(boxes[0].x);
  expect(boxes[2].width).toBeGreaterThan(boxes[0].width * 1.8);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => innerWidth + 1));
});
