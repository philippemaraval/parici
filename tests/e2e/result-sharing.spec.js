const { test, expect } = require("@playwright/test");
const { buildSync } = require("esbuild");
const path = require("node:path");

const bundle = buildSync({
  stdin: {
    contents: `export { handleDailyShareTextRuntime, handleDailyShareImageRuntime } from "./src/daily-runtime.js";
      export { mountResultShare } from "./src/public/js/collect-result-share.js";`,
    resolveDir: path.resolve(__dirname, "../.."),
  },
  bundle: true,
  write: false,
  globalName: "results",
}).outputFiles[0].text;

test("Daily and Collect keep the quartier out of clipboard, PNG and native caption", async ({
  page,
}) => {
  await page.setContent('<div id="result"></div>');
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => {
    window.drawn = [];
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      drawn.push(args[0]);
      return fillText.apply(this, args);
    };
    Object.defineProperties(navigator, {
      clipboard: {
        value: {
          writeText: async (text) => {
            window.copied = text;
          },
        },
      },
      canShare: { value: () => true },
      share: {
        value: async ({ files, text }) => {
          window.shared = { file: files[0].name, size: files[0].size, text };
        },
      },
    });
  });
  for (const mode of ["success", "failure", "collect"]) {
    await page.evaluate(async (mode) => {
      window.copied = "";
      window.shared = null;
      window.drawn = [];
      const streetName = "Rue du Test - BELLEVILLE";
      if (mode === "collect") {
        results.mountResultShare(document.querySelector("#result"), {
          card: { name: streetName, family: "street" },
          correct: true,
        });
        return;
      }
      const options = {
        dailyTargetData: {
          streetName,
          displayStreetName: mode === "success" ? "Rue du Test" : "",
        },
        result: {
          success: mode === "success",
          attempts: mode === "success" ? 1 : 7,
        },
        username: "Parici",
        dailyGuessHistory: [{ distance: 0 }],
        getDailyShareDateLabel: () => "19/11/2026",
        formatDailyDistanceForShare: () => "0 m",
        showMessage() {},
      };
      await results.handleDailyShareTextRuntime(options);
      results.handleDailyShareImageRuntime(options);
    }, mode);
    if (mode === "collect") {
      await page.locator("[data-copy-result]").click();
      await page.locator("[data-image-result]").click();
    }
    await page.waitForFunction(() => window.shared);
    const data = await page.evaluate(() => ({ shared, drawn, copied }));
    expect(data.copied).toContain("Rue du Test");
    expect(data.drawn).toContain("Rue du Test");
    expect(data.shared.size).toBeGreaterThan(1000);
    if (mode !== "collect") {
      expect(data.shared.text).toContain("Rue du Test");
      expect(data.copied).toContain(mode === "success" ? "1/7" : "X/7");
    }
    expect(JSON.stringify(data)).not.toMatch(/belleville/i);
  }
});
