const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { dailyDateKey } = require("../backend/daily-clock");

const ROOT = path.resolve(__dirname, "..");

test("daily challenge rolls over at 03:00 local time", () => {
  const source = fs.readFileSync(path.join(ROOT, "backend/server.js"), "utf8");
  const frontendDailySource = fs.readFileSync(path.join(ROOT, "src/daily.js"), "utf8");

  assert.match(
    source,
    /const DAILY_ROLLOVER_HOUR = readEnvIntegerInRange\('DAILY_ROLLOVER_HOUR', 3, 0, 23\);/,
  );
  assert.match(
    source,
    /dailyDateKey\(date, \{ timeZone: DAILY_TIMEZONE, rolloverHour: DAILY_ROLLOVER_HOUR \}\)/,
  );
  assert.doesNotMatch(source, /getDateKeyInZone\(DAILY_TIMEZONE\)/);

  assert.match(frontendDailySource, /export const DAILY_STORAGE_TIMEZONE = "Europe\/Paris";/);
  assert.match(frontendDailySource, /export const DAILY_STORAGE_ROLLOVER_HOUR = 3;/);
  const frontendClock = new Function(frontendDailySource
    .replace(/^import .*$/m, "").replaceAll("export ", "") + "\nreturn getTodayDailyStorageDate;")();
  for (const [instant, day] of [
    ["2026-03-29T00:59:59Z","2026-03-28"],["2026-03-29T01:00:00Z","2026-03-29"],
    ["2026-10-25T01:59:59Z","2026-10-24"],["2026-10-25T02:00:00Z","2026-10-25"],
  ]) {
    assert.equal(dailyDateKey(new Date(instant)),day);
    assert.equal(frontendClock(new Date(instant)),day);
  }
});

test("daily target cannot be changed after players started the date", () => {
  const serverSource = fs.readFileSync(path.join(ROOT, "backend/server.js"), "utf8");
  const databaseSource = fs.readFileSync(path.join(ROOT, "backend/database.js"), "utf8");

  assert.match(databaseSource, /async function countDailyUserAttemptsForDate\(date\)/);
  assert.match(serverSource, /if \(target\) return date;/);
  assert.match(serverSource, /db\.createDailyTargetIfAbsent\(/);
  assert.match(databaseSource, /ON CONFLICT \(date\) DO NOTHING/);
});

test("a Daily started before 03:00 can finish after the rollover", () => {
  const source = fs.readFileSync(path.join(ROOT, "backend/server.js"), "utf8");

  assert.match(source, /async function isDailyGuessDateAllowed/);
  assert.match(source, /shiftIsoDateKey\(expectedDate, -1\)/);
  assert.match(source, /db\.getDailyUserStatus\(userId, submittedDate\)/);
  assert.match(source, /previousStatus\.success !== true/);
  assert.match(source, /Number\(previousStatus\.attempts_count \|\| 0\) < 7/);
  assert.match(
    source,
    /await isDailyGuessDateAllowed\(\s*req\.user\.id,\s*parsed\.value\.date,\s*expectedDate/,
  );
});
