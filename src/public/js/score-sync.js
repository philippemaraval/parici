(() => {
  "use strict";
  const terminal = new Set([400, 403, 404, 409, 410, 422]);
  function createScoreSync({storage, owner, authenticated, answer, finish, onSaved, onSettled}) {
    let pending = null;
    const read = key => JSON.parse(storage.getItem(key) || "[]");
    const remove = (key, id) => storage.setItem(key, JSON.stringify(read(key).filter(item => item.payload.sessionId !== id)));
    return function flush() {
      if (!authenticated()) return Promise.resolve({rejected:[]});
      if (pending) return pending;
      const identity = owner(), key = "camino_pending_scores_" + identity;
      const archive = "camino_rejected_scores_" + identity;
      const checkOwner = () => {if (owner() !== identity || !authenticated()) throw new Error("La synchronisation reprendra avec ce compte.");};
      pending = (async () => {
        const rejected = [];
        // Read storage after each receipt so a newly completed game joins this drain.
        while (read(key).length) {
          checkOwner();
          const item = read(key)[0], id = item.payload.sessionId;
          try {
            for (const receipt of item.answers || []) {checkOwner();await answer(receipt);}
            checkOwner();
            const result = await finish(item.payload);
            checkOwner();
            if (!result?.success) throw new Error("Résultat non confirmé");
          } catch (error) {
            checkOwner();
            if (!terminal.has(error.status)) throw error;
            const entry = {...item, error:error.message, status:error.status, rejectedAt:Date.now()};
            const entries = read(archive);
            if (!entries.some(previous => previous.payload.sessionId === id)) storage.setItem(archive, JSON.stringify([...entries,entry]));
            rejected.push(entry);
            remove(key,id);
            onSettled?.(id);
            continue;
          }
          remove(key,id);
          onSettled?.(id);
          onSaved?.();
        }
        return {rejected};
      })().finally(() => {pending = null;});
      return pending;
    };
  }
  globalThis.CaminoScoreSync = {createScoreSync};
})();
