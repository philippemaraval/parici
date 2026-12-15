const { test, expect } = require("@playwright/test");
const path = require("node:path");
const os = require("node:os");

test.use({ hasTouch: true });
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
});

async function openMenu(page) {
  await page.locator("#site-menu-toggle").click();
  const drawer = page.locator("#site-menu-drawer");
  await expect(drawer).toBeVisible();
  await drawer.evaluate((node) =>
    Promise.allSettled(node.getAnimations().map((a) => a.finished)),
  );
  return drawer;
}
async function touch(page, start) {
  const cdp = await page.context().newCDPSession(page);
  const point = ({ x, y }) => [
    { x, y, id: 1, radiusX: 2, radiusY: 2, force: 1 },
  ];
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: point(start),
  });
  return {
    move: async (end) => {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: point(end),
      });
    },
    end: async () => {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await cdp.detach();
    },
    cancel: async () => {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchCancel",
        touchPoints: [],
      });
      await cdp.detach();
    },
  };
}
const offset = (drawer) =>
  drawer.evaluate(
    (node) => new DOMMatrixReadOnly(getComputedStyle(node).transform).m41,
  );
async function expectClosed(page, drawer) {
  await expect(drawer).toBeHidden();
  await expect(page.locator("html")).not.toHaveClass(/site-overlay-open/);
  await expect(page.locator("#site-menu-toggle")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(page.locator("#site-menu-toggle")).toBeFocused();
}

test("right swipe follows the finger and closes the shared menu on every main page", async ({
  page,
}, info) => {
  test.setTimeout(60000);
  for (const url of ["/", "/collect.html", "/explorer.html", "/regles.html"]) {
    await page.goto(url);
    let drawer = await openMenu(page);
    const box = await drawer.boundingBox();
    const start = { x: box.x + 24, y: box.y + 80 };
    const gesture = await touch(page, start);
    await gesture.move({ x: start.x + 35, y: start.y + 1 });
    await gesture.move({ x: start.x + 120, y: start.y + 2 });
    await expect.poll(() => offset(drawer)).toBeGreaterThan(100);
    await expect(drawer).toBeVisible();
    if (url === "/regles.html")
      await page.screenshot({
        path: path.join(
          os.tmpdir(),
          `camino-drawer-swipe-${info.project.name}.png`,
        ),
      });
    await gesture.end();
    await expectClosed(page, drawer);
    drawer = await openMenu(page);
    await expect.poll(() => offset(drawer)).toBe(0);
    await page.locator("[data-close-drawer]").click();
    await expectClosed(page, drawer);
  }
});

test("short, leftward and cancelled gestures keep the menu usable without triggering a link", async ({
  page,
}) => {
  await page.goto("/regles.html");
  const drawer = await openMenu(page);
  const link = drawer.locator('a[href="/versions.html"]');
  const box = await link.boundingBox();
  const start = { x: box.x + 30, y: box.y + box.height / 2 };
  for (const delta of [25, -25]) {
    const gesture = await touch(page, start);
    await gesture.move({ x: start.x + delta, y: start.y });
    await gesture.end();
    await expect(drawer).toBeVisible();
    await expect.poll(() => offset(drawer)).toBe(0);
    await expect(page).toHaveURL(/\/regles.html$/);
  }
  const cancelled = await touch(page, start);
  await cancelled.move({ x: start.x + 120, y: start.y });
  await expect.poll(() => offset(drawer)).toBeGreaterThan(100);
  await cancelled.cancel();
  await expect(drawer).toBeVisible();
  await expect.poll(() => offset(drawer)).toBe(0);
  // A real tap after a cancelled drag still navigates normally.
  await link.click();
  await expect(page).toHaveURL(/\/versions.html$/);
});

test("vertical gestures scroll settings and controls still respond to taps", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 420 });
  await page.goto("/regles.html");
  const drawer = await openMenu(page);
  await drawer.locator('[data-drawer-page="settings"]').click();
  await expect(drawer.locator('[name="sound"]')).toBeVisible();
  const before = await drawer.locator('[name="sound"]').isChecked();
  await drawer.locator('[name="sound"]').setChecked(!before);
  await expect(drawer.locator('[name="sound"]')).toBeChecked({
    checked: !before,
  });
  await expect
    .poll(() =>
      drawer.evaluate((node) => node.scrollHeight > node.clientHeight),
    )
    .toBe(true);
  const box = await drawer.boundingBox();
  const start = { x: box.x + box.width / 2, y: box.y + 330 };
  const gesture = await touch(page, start);
  for (const dy of [25, 50, 90, 140])
    await gesture.move({ x: start.x + 2, y: start.y - dy });
  await gesture.end();
  await expect
    .poll(() => drawer.evaluate((node) => node.scrollTop))
    .toBeGreaterThan(10);
  await expect(drawer).toBeVisible();
  await expect.poll(() => offset(drawer)).toBe(0);
  await drawer.evaluate((node) => {
    node.scrollTop = 0;
  });
  const heading = await drawer.locator(".site-drawer-heading").boundingBox();
  const swipe = await touch(page, { x: heading.x + 20, y: heading.y + 60 });
  await swipe.move({ x: heading.x + 140, y: heading.y + 60 });
  await swipe.end();
  await expectClosed(page, drawer);
  await openMenu(page);
  await drawer.locator('[data-drawer-page="contact"]').click();
  await expect(drawer.locator("h2")).toHaveText("Contact");
  const contact = await drawer.boundingBox();
  const contactSwipe = await touch(page, { x: contact.x + 24, y: 80 });
  await contactSwipe.move({ x: contact.x + 150, y: 80 });
  await contactSwipe.end();
  await expectClosed(page, drawer);
});

test("the cross, backdrop and Escape still close the menu with reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/regles.html");
  let drawer = await openMenu(page);
  let box = await drawer.boundingBox();
  let start = { x: box.x + 24, y: box.y + 80 };
  const gesture = await touch(page, start);
  await gesture.move({ x: start.x + 120, y: start.y });
  await gesture.end();
  await expectClosed(page, drawer);
  drawer = await openMenu(page);
  await page.locator("[data-close-drawer]").click();
  await expectClosed(page, drawer);
  drawer = await openMenu(page);
  box = await drawer.boundingBox();
  await page.mouse.click(box.x / 2, 100);
  await expectClosed(page, drawer);
  drawer = await openMenu(page);
  await page.keyboard.press("Escape");
  await expectClosed(page, drawer);
});
