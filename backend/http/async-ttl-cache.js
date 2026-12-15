const clone = (value) =>
  value == null ? value : JSON.parse(JSON.stringify(value));

function createAsyncTtlCache(ttlMs) {
  return {
    ttlMs: Math.max(0, Number(ttlMs) || 0),
    value: null,
    expiresAt: 0,
    inflight: null,
    key: "",
  };
}

async function readAsyncTtlCache(
  cache,
  loader,
  { key = "", force = false } = {},
) {
  if (
    !force &&
    cache.value !== null &&
    cache.key === key &&
    cache.expiresAt > Date.now()
  )
    return clone(cache.value);
  if (cache.inflight && cache.key === key) return clone(await cache.inflight);
  if (cache.key !== key) {
    cache.value = null;
    cache.expiresAt = 0;
  }
  cache.key = key;
  const pending = Promise.resolve()
    .then(loader)
    .then((value) => {
      // Invalidated or superseded requests may finish, but cannot repopulate the cache.
      if (cache.inflight === pending && cache.key === key) {
        cache.value = clone(value);
        cache.expiresAt = Date.now() + cache.ttlMs;
      }
      return value;
    })
    .finally(() => {
      if (cache.inflight === pending) cache.inflight = null;
    });
  cache.inflight = pending;
  return clone(await pending);
}

function invalidateAsyncTtlCache(cache) {
  cache.value = null;
  cache.expiresAt = 0;
  cache.inflight = null;
  cache.key = "";
}
module.exports = {
  createAsyncTtlCache,
  readAsyncTtlCache,
  invalidateAsyncTtlCache,
};
