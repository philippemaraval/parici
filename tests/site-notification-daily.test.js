const test = require("node:test");
const assert = require("node:assert/strict");
const { inbox } = require("../backend/domains/site-shell/service");
const social = require("../backend/domains/collect-social/service");

let originalEnabled;
test.beforeEach(() => {
  originalEnabled = social.enabled;
  social.enabled = () => false;
});
test.afterEach(() => {
  social.enabled = originalEnabled;
});

function fixture({ now, statuses = {}, reads = [] }) {
  const requestedDates = [];
  return {
    requestedDates,
    db: {
      pool: {
        query: async (sql) => {
          if (sql.includes("clock_timestamp()"))
            return {
              rows: [
                {
                  snapshot: now,
                  day: new Intl.DateTimeFormat("en-CA", {
                    timeZone: "Europe/Paris",
                  }).format(new Date(now)),
                },
              ],
            };
          if (sql.includes("SELECT username"))
            return { rows: [{ username: "DailyFixture" }] };
          if (sql.includes("admin_campaign_deliveries")) return { rows: [] };
          if (sql.includes("collect_quota_notifications")) return { rows: [] };
          if (sql.includes("site_notification_reads")) return { rows: reads };
          if (sql.includes("AS collect_public")) return { rows: [{ collect_public: false }] };
          throw Error("Unexpected query: " + sql);
        },
      },
      releaseDueCollectQuotas: async () => {},
      getDailyUserStatus: async (_user, day) => {
        requestedDates.push(day);
        return statuses[day] || null;
      },
    },
  };
}

test("the new Daily notification stays absent from midnight until 02:59:59 Paris time", async () => {
  for (const now of [
    "2026-11-15T23:00:00Z",
    "2026-11-16T00:00:00Z",
    "2026-11-16T01:59:59Z",
  ]) {
    const f = fixture({
      now,
      statuses: { "2026-11-15": { success: true, attempts_count: 2 } },
    });
    const result = await inbox(f.db, 1);
    assert.deepEqual(f.requestedDates, ["2026-11-15"]);
    assert.deepEqual(result.items, []);
    assert.equal(result.unread, 0);
  }
});

test("at 03:00 the new Daily gets its own unread notification", async () => {
  const f = fixture({
    now: "2026-11-16T02:00:00Z",
    reads: [{ event_key: "daily:2026-11-15", seen_at: "2026-11-15T10:00:00Z" }],
  });
  const result = await inbox(f.db, 1);
  assert.deepEqual(f.requestedDates, ["2026-11-16"]);
  assert.equal(result.items[0].key, "daily:2026-11-16");
  assert.equal(result.items[0].title, "Ton Daily du jour t’attend");
  assert.equal(result.items[0].unread, true);
  assert.equal(result.unread, 1);
});

test("an unfinished Daily keeps its existing read state before 03:00", async () => {
  const f = fixture({
    now: "2026-11-16T01:59:59Z",
    statuses: { "2026-11-15": { success: false, attempts_count: 2 } },
    reads: [{ event_key: "daily:2026-11-15", seen_at: "2026-11-15T10:00:00Z" }],
  });
  const result = await inbox(f.db, 1);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].key, "daily:2026-11-15");
  assert.match(result.items[0].detail, /Reprendre la partie/);
  assert.equal(result.unread, 0);
});

test("an old premature read cannot suppress the notification when the Daily really becomes available", async () => {
  const f = fixture({
    now: "2026-11-16T02:00:00Z",
    reads: [{ event_key: "daily:2026-11-16", seen_at: "2026-11-15T23:30:00Z" }],
  });
  const result = await inbox(f.db, 1);
  assert.equal(result.items[0].key, "daily:2026-11-16");
  assert.equal(result.unread, 1);
});

test("notifications use the configured Daily clock rather than the database calendar date", async () => {
  const f = fixture({ now: "2026-07-15T01:30:00Z" });
  const result = await inbox(f.db, 1, {
    timeZone: "Europe/Paris",
    rolloverHour: 4,
  });
  assert.deepEqual(f.requestedDates, ["2026-07-14"]);
  assert.equal(result.items[0].key, "daily:2026-07-14");
});

test("a completed or exhausted Daily never adds a new unread reminder", async () => {
  for (const status of [
    { success: true, attempts_count: 2 },
    { success: false, attempts_count: 7 },
  ]) {
    const f = fixture({
      now: "2026-11-16T02:00:00Z",
      statuses: { "2026-11-16": status },
    });
    const result = await inbox(f.db, 1);
    assert.deepEqual(result.items, []);
    assert.equal(result.unread, 0);
  }
});
