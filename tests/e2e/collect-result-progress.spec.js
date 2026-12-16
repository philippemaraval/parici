const { expectNumberLayout } = require("./support/assert-number-layout");
const { test, expect } = require("@playwright/test");
async function setup(
  page,
  { errors = 1, quota = () => ({ copies: 2, limit: 4 }) } = {},
) {
  await page.addInitScript(() =>
    localStorage.setItem("camino_auth_token", "review-fixture"),
  );
  await page.route(/^https:\/\//, (r) => r.abort());
  await page.route("**/api/health", (r) =>
    r.fulfill({ json: { database: "ready", collectApiVersion: 5 } }),
  );
  const calls = [],
    answers = [];
  let position = 1,
    mode = "revision",
    scope = "",
    correct = 0,
    wrong = 0;
  const names = ["A", "C"];
  const review = () => ({
    sessionId: "session-1",
    mode,
    scope,
    total: 2,
    position,
    answered: answers.length,
    correct,
    errors: wrong,
  });
  const game = () => ({
    gameId: "review-" + position,
    maxAttempts: 1,
    review: review(),
    card: {
      family: "street",
      name: names[position - 1],
      imageReference: "/apple-touch-icon.png",
    },
  });
  await page.route("**/api/collect/**", async (r) => {
    const req = r.request(),
      url = new URL(req.url()),
      path = url.pathname;
    if (path === "/api/collect/reviews/counts")
      return r.fulfill({
        json: {
          revision: 2,
          errors,
          albums: {
            streets: { revision: 2, errors },
            "personal-7": { revision: 1, errors },
          },
        },
      });
    if (path === "/api/collect/reviews") {
      const b = req.postDataJSON();
      calls.push(b);
      mode = b.mode;
      scope = b.scope;
      return r.fulfill({ json: game() });
    }
    if (path === "/api/collect/reviews/session-1/next") {
      position++;
      return r.fulfill({
        json:
          position > 2
            ? {
                complete: true,
                review: { ...review(), remainingErrors: wrong },
              }
            : game(),
      });
    }
    if (path.includes("/api/collect/reviews/games/")) {
      const answer = req.postDataJSON().answerEntityId,
        ok = answer === names[position - 1];
      answers.push(answer);
      if (ok) correct++;
      else wrong++;
      return r.fulfill({
        json: {
          correct: ok,
          rewardGranted: false,
          rewardAvailable: false,
          rewardBlockedReason: "review",
          review: review(),
          maxAttempts: 1,
          guesses: [
            { answerEntityId: answer, answerName: answer, correct: ok },
          ],
          card: {
            family: "street",
            name: names[position - 1],
            sourceEntityId: names[position - 1],
            rarity: 1,
          },
        },
      });
    }
    if (path === "/api/collect/games")
      throw new Error("Review must never request a rewarded game");
    if (path === "/api/collect/map/street") {
      await page.waitForFunction(() => Boolean(window.L?.geoJSON));
      await page.evaluate(() => {
        if (window.reviewMapHook) return;
        window.reviewMapHook = true;
        const original = window.L.geoJSON;
        window.L.geoJSON = (...args) => {
          const layer = original(...args);
          window.reviewTestLayer = layer;
          return layer;
        };
      });
      return r.fulfill({
        json: {
          type: "FeatureCollection",
          features: ["A", "B", "C"].map((name, i) => ({
            type: "Feature",
            properties: { name, collect_entity_id: name },
            geometry: {
              type: "LineString",
              coordinates: [
                [2.334 + i * 0.014, 48.8566],
                [2.335 + i * 0.014, 48.8566],
              ],
            },
          })),
        },
      });
    }
    if (path === "/api/collect/albums")
      return r.fulfill({
        json: {
          albums: [
            {
              slug: "streets",
              name: "Toutes les rues",
              owned_active_card_count: 2,
              active_card_count: 3,
              progress: 66,
            },
          ],
          badges: [],
        },
      });
    if (path === "/api/collect/personal-albums")
      return r.fulfill({
        json: { albums: [{ id: 7, name: "Mes balades", total: 2, owned: 1 }] },
      });
    if (path === "/api/collect/personal-albums/7/cards")
      return r.fulfill({
        json: { album: { id: 7, name: "Mes balades" }, cards: [], total: 0 },
      });
    if (path.includes("/collection/page"))
      return r.fulfill({
        json: {
          cards: [],
          summary: { owned: 2, active: 3, copies: 2 },
          total: 0,
          page: 1,
          pageSize: 50,
        },
      });
    if (path.endsWith("/pending")) return r.fulfill({ json: { game: null } });
    if (path.endsWith("/quota")) return r.fulfill({ json: quota() });
    if (path.endsWith("/goal")) return r.fulfill({ json: { goal: null } });
    if (path.includes("/leaderboard")) return r.fulfill({ json: [] });
    if (path.endsWith("/weekly-challenge"))
      return r.fulfill({
        json: {
          personal: { progress: [], score: 0 },
          leaderboard: [],
          startsAt: "2026-10-19",
          endsAt: "2026-10-26",
        },
      });
    return r.fulfill({ json: {} });
  });
  return { calls, answers };
}
async function choose(page, name) {
  await expect(page.locator("#collect-map")).toBeVisible();
  await expect(page.locator("#collect-next")).toBeHidden();
  await page.locator("#collect-map").scrollIntoViewIfNeeded();
  const point = await page.evaluate((name) => {
    const l = window.reviewTestLayer
      .getLayers()
      .find((l) => l.feature.properties.name === name);
    const map = l._map;
    const center = l.getBounds().getCenter();
    const point = map.latLngToContainerPoint(center);
    const rect = map.getContainer().getBoundingClientRect();
    const controls = document
      .querySelector("#collect-game-controls")
      .getBoundingClientRect();
    // In landscape the clue can cover the centre of the map.
    if (point.y + rect.top <= controls.bottom) {
      map.panBy([0, point.y + rect.top - (controls.bottom + rect.bottom) / 2], {
        animate: false,
      });
    }
    return map.latLngToContainerPoint(center);
  }, name);
  const box = await page.locator("#collect-map").boundingBox();
  await page.mouse.click(box.x + point.x, box.y + point.y);
  await page.mouse.click(box.x + point.x, box.y + point.y);
}

test("result shows three album changes and opens the targeted personal album", async ({
  page,
}, info) => {
  await setup(page);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/collect/leaderboard", (route) =>
    route.fulfill({
      json: Array.from({ length: 9 }, (_, i) => ({
        rank: i + 1,
        position: i + 1,
        username: `Joueur ${i + 1}`,
        owned_cards: 20 - i,
        total_copies: 25 - i,
      })),
    }),
  );
  await page.route("**/api/collect/games", (r) =>
    r.fulfill({
      json: {
        gameId: "00000000-0000-4000-8000-000000000001",
        maxAttempts: 1,
        guesses: [],
        quota: { copies: 0, limit: 4 },
        card: {
          family: "street",
          name: "A",
          imageReference: "/apple-touch-icon.png",
        },
      },
    }),
  );
  await page.route(
    "**/api/collect/games/00000000-0000-4000-8000-000000000001/answer",
    (r) =>
      r.fulfill({
        json: {
          correct: true,
          rewardGranted: true,
          ownedCount: 1,
          card: {
            id: 1,
            collectionNumber: 1,
            imageReference: "/apple-touch-icon.png",
            family: "street",
            name: "A",
            sourceEntityId: "A",
            rarity: 2,
            rarityLabel: "Peu commune",
          },
          newBadges: [{ name: "Premiers pas" }],
          progress: {
            kind: "new",
            collection: { before: 4, after: 5, total: 20 },
            otherAlbumCount: 4,
            albums: [
              {
                slug: "personal-7",
                name: "Mes balades",
                targeted: true,
                before: 8,
                after: 9,
                total: 12,
              },
              {
                slug: "streets",
                name: "Toutes les rues",
                before: 2,
                after: 3,
                total: 3,
                complete: true,
              },
              {
                slug: "monuments",
                name: "Patrimoine",
                before: 10,
                after: 11,
                total: 15,
              },
            ],
          },
        },
      }),
  );
  await page.goto("/collect.html?e2eMap=1");
  await page.locator("#collect-next").click();
  await expect(page.locator("#collect-map")).toBeVisible();
  await page.locator("#collect-visual-hint").evaluate((n) => (n.open = false));
  await choose(page, "A");
  const result = page.locator("#collect-result-progress");
  await expect(result).toContainText("Nouvelle carte !");
  const details = result.locator("details");
  await expect(details).not.toHaveAttribute("open", "");
  expect((await result.boundingBox()).height).toBeLessThan(90);
  await result.locator("summary").click();
  await expect(details).toHaveAttribute("open", "");
  await expect(result).toContainText("Peu commune");
  await expect(result).toContainText("4 → 5/20");
  await expect(result).toContainText("8 → 9/12");
  await expect(result).toContainText("Album terminé !");
  await expect(result).toContainText("Premiers pas");
  await expect(result.locator("li")).toHaveCount(3);
  await expect(result).toContainText("Voir les autres albums (+4)");
  await expect(page.locator("#collect-next")).toHaveText("Lieu suivant");
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const actions = page.locator(
      "#approved-result-share button, .approved-collect-ranking-preview > button",
    );
    await expect(actions).toHaveCount(3);
    for (const action of await actions.all()) {
      await expect(action).toBeVisible();
      await expect(action).toHaveCSS("border-top-color", "rgb(196, 56, 50)");
      await expect(action).toHaveCSS("padding-left", "16px");
      expect((await action.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
  }
  await result.locator("summary").click();
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.locator("#collect-game-controls").evaluate((node) => {
      node.scrollTop = 0;
    });
    const card = page.locator("#collect-revealed-card .collect-card");
    await expect(card).toBeVisible();
    const bounds = await card.boundingBox();
    const controls = await page.locator("#collect-game-controls").boundingBox();
    expect(bounds.y).toBeGreaterThanOrEqual(controls.y);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(
      Math.min(height, controls.y + controls.height),
    );
    expect((await result.boundingBox()).height).toBeLessThan(90);
    expect(
      await card.evaluate((node) => getComputedStyle(node).animationName),
    ).toBe("collect-card-turn");
    await expectNumberLayout(result.locator("summary"));
    await page.screenshot({
      path: info.outputPath(`collect-compact-${width}.png`),
    });
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("#collect-revealed-card .collect-card")).toHaveCSS(
    "animation-name",
    "none",
  );
  await page.setViewportSize(
    info.project.name === "mobile-chromium"
      ? { width: 390, height: 844 }
      : { width: 1440, height: 900 },
  );
  await page.screenshot({
    path: info.outputPath("collect-result.png"),
    fullPage: true,
  });
  await result.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(details).toHaveAttribute("open", "");
  await result.getByRole("button", { name: "Ouvrir Mes balades" }).click();
  await expect(page.locator("#personal-album-title")).toHaveText("Mes balades");
  await expect(page.locator("#personal-album-view")).toBeVisible();
  expect(errors).toEqual([]);
});

test("duplicate, fragment, wrong and quota results show only earned progress and reset on replay", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await setup(page);
  let turn = 0;
  const card = {
    id: 1,
    collectionNumber: 1,
    imageReference: "/apple-touch-icon.png",
    family: "street",
    name: "A",
    sourceEntityId: "A",
    rarity: 1,
    rarityLabel: "Commune",
  };
  const results = [
    {
      correct: true,
      rewardGranted: true,
      ownedCount: 3,
      card,
      progress: {
        kind: "duplicate",
        collection: { before: 2, after: 2, total: 3 },
        albums: [],
        otherAlbumCount: 0,
      },
    },
    {
      correct: true,
      rewardGranted: false,
      card,
      fragments: { earned: 1, count: 2, required: 4 },
    },
    { correct: false, rewardGranted: false, card },
    { correct: true, rewardGranted: false, card, rewardBlockedReason: "quota" },
    {
      correct: true,
      rewardGranted: true,
      ownedCount: 1,
      card,
      fragments: { earned: 1, count: 4, required: 4 },
    },
  ];
  await page.route("**/api/collect/games", (r) =>
    r.fulfill({
      json: {
        gameId: "00000000-0000-4000-8000-00000000000" + (turn + 1),
        card: { ...card, imageReference: "/apple-touch-icon.png" },
        maxAttempts: 1,
        guesses: [],
        quota: { copies: 0, limit: 4 },
      },
    }),
  );
  await page.route("**/api/collect/games/*/answer", (r) =>
    r.fulfill({ json: results[turn++] }),
  );
  await page.goto("/collect.html?e2eMap=1");
  for (const text of [
    "Doublon · 3 exemplaires",
    "+1 fragment · 2/4",
    "Un lieu à revoir",
    "Quota atteint",
    "Carte assemblée",
  ]) {
    await page.locator("#collect-next").click();
    await expect(page.locator("#collect-result-progress")).toBeHidden();
    await expect(page.locator("#collect-map")).toBeVisible();
    await page
      .locator("#collect-visual-hint")
      .evaluate((n) => (n.open = false));
    await choose(page, "A");
    await expect(page.locator("#collect-result-progress")).toContainText(text);
    await expect(page.locator("#collect-result-progress li")).toHaveCount(0);
    if (text.startsWith("Doublon"))
      await expect(
        page.locator("#collect-result-progress details"),
      ).not.toHaveAttribute("open", "");
    await expect(page.locator("#collect-next")).toHaveText("Lieu suivant");
  }
});

async function expectScrollableResult(page, awarded) {
  // The result is a page. Check the whole card and the replay controls
  // separately between the fixed header and navigation, even in landscape.
  const viewport = page.viewportSize();
  for (const selector of [
    ...(awarded ? ["#collect-revealed-card .collect-card"] : []),
    "#collect-quota-notice",
    "#collect-next",
  ]) {
    const locator = page.locator(selector);
    await expect(locator).toBeVisible();
    await expect(async () => {
      const bounds = await locator.evaluate((el) => {
        el.scrollIntoView({ block: "center", behavior: "instant" });

        const header = document
          .querySelector(".site-header")
          .getBoundingClientRect();
        const nav = document
          .querySelector("nav.site-nav")
          .getBoundingClientRect();
        const top =
          nav.top < innerHeight / 2
            ? Math.max(header.bottom, nav.bottom)
            : header.bottom;
        const bottom = nav.top > innerHeight / 2 ? nav.top : innerHeight;
        const before = el.getBoundingClientRect();
        window.scrollBy({
          top: (before.top + before.bottom - top - bottom) / 2,
          behavior: "instant",
        });
        const r = el.getBoundingClientRect();
        const visible = Math.min(r.bottom, bottom) - Math.max(r.top, top);
        return {
          visible,
          required: Math.min(r.height, bottom - top),
          x: r.left,
          right: r.right,
          width: r.width,
          reachable: el.contains(
            document.elementFromPoint(
              r.left + r.width / 2,
              r.top + r.height / 2,
            ),
          ),
        };
      });
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(viewport.width + 1);
      expect(bounds.visible).toBeGreaterThanOrEqual(bounds.required - 2);
      expect(bounds.reachable).toBe(true);
      if (
        selector.includes(".collect-card") &&
        viewport.width >= 600 &&
        viewport.height <= 600
      )
        expect(bounds.width).toBeGreaterThan(140);
    }).toPass({ timeout: 5000 });
  }
}

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [1440, 900],
  [844, 390],
]) {
  for (const awarded of [true, false]) {
    test(`complete Collect result, replay and quota warning remain reachable at ${width}x${height}, award=${awarded}`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce" });
      let copies = awarded ? 3 : 4;
      await setup(page, { quota: () => ({ copies, limit: 4 }) });
      const card = {
        id: 1,
        family: "street",
        name: "A",
        sourceEntityId: "A",
        imageReference: "/apple-touch-icon.png",
        collectionNumber: 1,
        rarity: 5,
        rarityLabel: "Légendaire",
        description:
          "Une longue description pour vérifier que la carte reste entièrement visible, avec son nom et son pied de carte.",
      };
      await page.route("**/api/collect/games", (route) =>
        route.fulfill({
          json: {
            gameId: "00000000-0000-4000-8000-000000000009",
            guesses: [],
            quota: { copies: 3, limit: 4 },
            card,
            maxAttempts: 1,
          },
        }),
      );
      await page.route(
        "**/api/collect/games/00000000-0000-4000-8000-000000000009/answer",
        (route) => {
          copies = 4;
          return route.fulfill({
            json: {
              correct: awarded,
              rewardGranted: awarded,
              ownedCount: 1,
              card,
              ...(awarded ? {} : { rewardBlockedReason: "quota" }),
              progress: awarded
                ? {
                    kind: "new",
                    collection: { before: 2, after: 3, total: 20 },
                    albums: [
                      {
                        slug: "streets",
                        name: "Toutes les rues",
                        before: 2,
                        after: 3,
                        total: 3,
                        complete: true,
                      },
                    ],
                  }
                : undefined,
            },
          });
        },
      );
      await page.goto("/collect.html?e2eMap=1");
      await expect(page.locator("#collect-quota-notice"))[
        awarded ? "toBeHidden" : "toBeVisible"
      ]();
      await page.locator("#collect-next").click();
      await expect(page.locator("#collect-quota-notice")).toBeHidden();
      await page.locator("#collect-visual-hint").evaluate((node) => {
        node.open = false;
      });
      await choose(page, "A");
      await expect(page.locator("#collect-next")).toHaveText("Lieu suivant");
      await expectScrollableResult(page, awarded);
      await expect(page.locator("#collect-next")).toHaveAttribute(
        "aria-describedby",
        "collect-quota-notice",
      );
      await page.screenshot({ path: info.outputPath("collect-result.png") });
      if (awarded) {
        await page.locator("#collect-result-progress summary").click();
        await expectScrollableResult(page, true);
      }
      await page.locator("#collect-next").click();
      await expect(page.locator("#collect-next")).toBeHidden();
      await expect(page.locator("#collect-quota-notice")).toBeHidden();
      await expect(page.locator("#collect-game-controls")).not.toHaveClass(
        /is-result/,
      );
    });
  }
}

for (const awarded of [true, false]) {
  test(`quiz result keeps replay visible and the complete award, award=${awarded}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await setup(page, { quota: () => ({ copies: 4, limit: 4 }) });
    const card = {
      id: 1,
      family: "street",
      name: "A",
      sourceEntityId: "A",
      imageReference: "/apple-touch-icon.png",
      collectionNumber: 1,
      rarity: 5,
      fragments_enabled: true,
      fragments_required: 2,
    };
    await page.route("**/api/collect/games", (r) =>
      r.fulfill({
        json: {
          gameId: "00000000-0000-4000-8000-000000000008",
          guesses: [],
          quota: { copies: 3, limit: 4 },
          card,
          maxAttempts: 1,
        },
      }),
    );
    await page.route(
      "**/api/collect/games/00000000-0000-4000-8000-000000000008/answer",
      (r) =>
        r.fulfill({
          json: {
            stage: "question",
            fragments: { count: 1, required: 2 },
            question: {
              theme: "Histoire",
              text: "Une question pour apprendre à découvrir ce lieu",
              answers: ["A", "B", "C", "D"],
            },
          },
        }),
    );
    await page.route(
      "**/api/collect/games/00000000-0000-4000-8000-000000000008/question",
      (r) =>
        r.fulfill({
          json: {
            correct: true,
            rewardGranted: awarded,
            ownedCount: 1,
            card,
            fragments: {
              earned: awarded ? 1 : 0,
              count: awarded ? 2 : 1,
              required: 2,
              correct: awarded,
              correctIndex: 0,
              explanation: "Une explication détaillée sur le lieu. ".repeat(12),
              sources: ["https://example.com/source"],
            },
          },
        }),
    );
    await page.goto("/collect.html?e2eMap=1");
    await page.locator("#collect-next").click();
    await page.locator("#collect-visual-hint").evaluate((n) => {
      n.open = false;
    });
    await choose(page, "A");
    await page.locator("#collect-question-answers button").first().click();
    await expect(page.locator("#collect-next")).toHaveText("Lieu suivant");
    if (awarded) {
      await expect(page.locator("#collect-question")).toBeHidden();
      await expectScrollableResult(page, true);
      await expect(page.locator("#collect-result-progress")).toContainText(
        "En savoir plus",
      );
    } else {
      await expect(page.locator("#collect-question")).toBeVisible();
      const replay = await page.locator("#collect-next").boundingBox();
      const notice = await page.locator("#collect-quota-notice").boundingBox();
      expect(replay.y + replay.height).toBeLessThanOrEqual(568);
      expect(notice.y).toBeGreaterThanOrEqual(0);
      expect(notice.y + notice.height).toBeLessThanOrEqual(replay.y);
      await expect(page.locator("#collect-question-continue")).toBeHidden();
      await expect(
        page.locator("#collect-question #collect-next"),
      ).toBeVisible();
    }
    await page.locator("#collect-next").click();
    await expect(page.locator("#collect-next")).toBeHidden();
  });
}

test("quota warning clears when a card becomes available again", async ({
  page,
}) => {
  const availableAt = Date.now() + 5000;
  await setup(page, {
    quota: () =>
      Date.now() < availableAt
        ? {
            copies: 4,
            limit: 4,
            nextAvailableAt: new Date(availableAt).toISOString(),
          }
        : { copies: 3, limit: 4 },
  });
  await page.goto("/collect.html?e2eMap=1");
  await expect(page.locator("#collect-quota-notice")).toBeVisible();
  await expect(page.locator("#collect-quota-notice")).toBeHidden({
    timeout: 10000,
  });
  await expect(page.locator("#collect-next")).not.toHaveAttribute(
    "aria-describedby",
  );
});
