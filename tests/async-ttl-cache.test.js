const test = require("node:test"),
  assert = require("node:assert/strict");
const {
  createAsyncTtlCache,
  readAsyncTtlCache,
  invalidateAsyncTtlCache,
} = require("../backend/http/async-ttl-cache");
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};

test("a leaderboard query started before a score cannot overwrite the refreshed cache", async () => {
  const cache = createAsyncTtlCache(60000),
    old = deferred(),
    fresh = deferred();
  const before = readAsyncTtlCache(cache, () => old.promise, { key: "all" });
  invalidateAsyncTtlCache(cache);
  const after = readAsyncTtlCache(cache, () => fresh.promise, { key: "all" });
  fresh.resolve([{ score: 200 }]);
  assert.deepEqual(await after, [{ score: 200 }]);
  old.resolve([{ score: 100 }]);
  assert.deepEqual(await before, [{ score: 100 }]);
  const current = await readAsyncTtlCache(
    cache,
    () => {
      throw Error("unexpected reload");
    },
    { key: "all" },
  );
  assert.deepEqual(current, [{ score: 200 }]);
  current[0].score = 0;
  assert.deepEqual(await readAsyncTtlCache(cache, () => [], { key: "all" }), [
    { score: 200 },
  ]);
});

test("finishing an invalidated request preserves the newer pending query and its shared readers", async () => {
  const cache = createAsyncTtlCache(60000),
    old = deferred(),
    fresh = deferred();
  const before = readAsyncTtlCache(cache, () => old.promise, { key: "all" });
  invalidateAsyncTtlCache(cache);
  const after = readAsyncTtlCache(cache, () => fresh.promise, { key: "all" });
  old.resolve("old");
  await before;
  const joined = readAsyncTtlCache(
    cache,
    () => {
      throw Error("duplicate query");
    },
    { key: "all" },
  );
  fresh.resolve("new");
  assert.equal(await after, "new");
  assert.equal(await joined, "new");
});

test("a failed obsolete query cannot clear a pending replacement", async () => {
  const cache = createAsyncTtlCache(60000),
    old = deferred(),
    fresh = deferred();
  const before = readAsyncTtlCache(cache, () => old.promise, { key: "all" });
  invalidateAsyncTtlCache(cache);
  const after = readAsyncTtlCache(cache, () => fresh.promise, { key: "month" });
  old.reject(Error("old failed"));
  await assert.rejects(before, /old failed/);
  const joined = readAsyncTtlCache(
    cache,
    () => {
      throw Error("duplicate query");
    },
    { key: "month" },
  );
  fresh.resolve("new");
  assert.equal(await after, "new");
  assert.equal(await joined, "new");
});

test("switching the date or period cannot expose the previous key while the new query loads", async () => {
  const cache = createAsyncTtlCache(60000);
  await readAsyncTtlCache(cache, () => Promise.resolve("yesterday"), {
    key: "2026-11-14",
  });
  const fresh = deferred();
  const first = readAsyncTtlCache(cache, () => fresh.promise, {
    key: "2026-11-15",
  });
  const second = readAsyncTtlCache(
    cache,
    () => {
      throw Error("duplicate query");
    },
    { key: "2026-11-15" },
  );
  fresh.resolve("today");
  assert.equal(await first, "today");
  assert.equal(await second, "today");
});
