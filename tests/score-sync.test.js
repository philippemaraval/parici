const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ctx = vm.createContext({});
vm.runInContext(
  fs.readFileSync(require.resolve("../src/public/js/score-sync.js"), "utf8"),
  ctx,
);
const { createScoreSync } = ctx.CaminoScoreSync;
const item = (id) => ({
  payload: { sessionId: id, score: 10 },
  answers: [
    {
      sessionId: id,
      index: 0,
      requestId: "receipt-" + id,
      answerName: "Rue du test",
    },
  ],
});
function setup(items, overrides = {}) {
  const data = new Map([["camino_pending_scores_test", JSON.stringify(items)]]);
  const storage = {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value),
  };
  const saved = [],
    settled = [],
    sent = [];
  const flush = createScoreSync({
    storage,
    owner: () => "test",
    authenticated: () => true,
    answer: async () => {},
    finish: async (payload) => {
      sent.push(payload.sessionId);
      return { success: true };
    },
    onSaved: () => saved.push(true),
    onSettled: (id) => settled.push(id),
    ...overrides,
  });
  return {
    storage,
    flush,
    saved,
    settled,
    sent,
    read: (key) => JSON.parse(storage.getItem(key) || "[]"),
  };
}

test("a refused old game is preserved separately and cannot block a valid completed game", async () => {
  const sync = setup([item("incomplete"), item("complete")], {
    finish: async (payload) => {
      if (payload.sessionId === "incomplete")
        throw Object.assign(Error("Session incomplète"), { status: 409 });
      return { success: true };
    },
  });
  const result = await sync.flush();
  assert.equal(result.rejected.length, 1);
  assert.equal(sync.saved.length, 1);
  assert.equal(sync.read("camino_pending_scores_test").length, 0);
  const rejected = sync.read("camino_rejected_scores_test");
  assert.equal(rejected[0].payload.sessionId, "incomplete");
  assert.equal(rejected[0].answers[0].requestId, "receipt-incomplete");
  assert.equal(rejected[0].error, "Session incomplète");
  assert.deepEqual(sync.settled, ["incomplete", "complete"]);
});

test("a missing old answer session does not discard the next valid game", async () => {
  const sync = setup([item("missing"), item("complete")], {
    answer: async (answer) => {
      if (answer.sessionId === "missing")
        throw Object.assign(Error("Session introuvable"), { status: 404 });
    },
  });
  await sync.flush();
  assert.deepEqual(sync.sent, ["complete"]);
  assert.equal(
    sync.read("camino_rejected_scores_test")[0].answers[0].requestId,
    "receipt-missing",
  );
});

test("network and server errors retain all receipts for a later retry", async () => {
  let unavailable = true;
  const sync = setup([item("first"), item("second")], {
    finish: async () => {
      if (unavailable)
        throw Object.assign(Error("Indisponible"), { status: 503 });
      return { success: true };
    },
  });
  await assert.rejects(sync.flush(), /Indisponible/);
  assert.equal(sync.read("camino_pending_scores_test").length, 2);
  assert.equal(sync.read("camino_rejected_scores_test").length, 0);
  unavailable = false;
  await sync.flush();
  assert.equal(sync.saved.length, 2);
  assert.equal(sync.read("camino_pending_scores_test").length, 0);
});

test("games completed during an ongoing drain are sent once in the same drain", async () => {
  let finishFirst;
  const first = new Promise((resolve) => {
    finishFirst = resolve;
  });
  const calls = [];
  const sync = setup([item("first")], {
    finish: async (payload) => {
      calls.push(payload.sessionId);
      if (payload.sessionId === "first") await first;
      return { success: true };
    },
  });
  const a = sync.flush();
  await Promise.resolve();
  await Promise.resolve();
  const pending = sync.read("camino_pending_scores_test");
  pending.push(item("second"));
  sync.storage.setItem("camino_pending_scores_test", JSON.stringify(pending));
  const b = sync.flush();
  finishFirst();
  await Promise.all([a, b]);
  assert.deepEqual(calls, ["first", "second"]);
  assert.equal(sync.saved.length, 2);
  assert.equal(sync.read("camino_pending_scores_test").length, 0);
});

test("switching accounts preserves the original queue and does not refresh another account", async () => {
  let owner = "test",
    finish;
  const response = new Promise((resolve) => {
    finish = resolve;
  });
  const sync = setup([item("first")], {
    owner: () => owner,
    finish: () => response,
  });
  const pending = sync.flush();
  await Promise.resolve();
  await Promise.resolve();
  owner = "other";
  finish({ success: true });
  await assert.rejects(pending, /ce compte/);
  assert.equal(sync.read("camino_pending_scores_test").length, 1);
  assert.equal(sync.saved.length, 0);
  assert.equal(sync.read("camino_rejected_scores_test").length, 0);
});

test("an unconfirmed response and expired authentication do not acknowledge a score", async () => {
  for (const response of [
    async () => ({ success: false }),
    async () => {
      throw Object.assign(Error("Session expirée"), { status: 401 });
    },
  ]) {
    const sync = setup([item("first")], { finish: response });
    await assert.rejects(sync.flush());
    assert.equal(sync.read("camino_pending_scores_test").length, 1);
    assert.equal(sync.read("camino_rejected_scores_test").length, 0);
  }
});
