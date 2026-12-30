import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { testServer } from "./test-server.mjs";

const server = await testServer();
try {
  const { EventFeed } = await server.ssrLoadModule("/apps/web/src/features/events/eventFeed.ts");
  const cache = await server.ssrLoadModule("/apps/web/src/features/events/eventCache.ts");
  const key = ["project", "user", "baby"];
  const initial = { events: [{ id: "a", babyId: "baby" }], versions: { a: "1" } };
  const newer = { events: [{ id: "b", babyId: "baby" }], versions: { b: "2" } };

  // Node has no IndexedDB. Failed opens, quota errors and a stalled transaction are optional cache misses.
  assert.equal(await cache.readEventCache(key), undefined);
  await cache.writeEventCache(key, initial);

  // Provide only the IndexedDB request/transaction surface the cache consumes.
  const entries = new Map();
  const db = {
    transaction() {
      const transaction = { objectStore: () => store };
      setImmediate(() => transaction.oncomplete());
      return transaction;
    },
  };
  globalThis.indexedDB = {
    open() {
      const request = { result: db };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
  globalThis.IDBKeyRange = {
    upperBound: (max) => ({ includes: (value) => value <= max }),
    bound: (lower, upper) => {
      assert.deepEqual(upper, [...lower, []]);
      return { includes: (value) => lower.every((part, index) => value[index] === part) };
    },
  };
  function cursorFor(keys) {
    let index = 0;
    const request = {};
    function advance() {
      const key = keys[index++];
      request.result = key && { key, primaryKey: key, continue: advance };
      queueMicrotask(() => request.onsuccess());
    }
    advance();
    return request;
  }
  const allKeys = () => Array.from(entries.keys(), (key) => JSON.parse(key));
  const store = {
    get(key) {
      const request = { result: entries.get(JSON.stringify(key)) };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
    put(value, key) { entries.set(JSON.stringify(key), structuredClone(value)); },
    delete(key) {
      const keys = Array.isArray(key) ? [key] : allKeys().filter((entry) => key.includes(entry));
      for (const entry of keys) entries.delete(JSON.stringify(entry));
    },
    openKeyCursor: (range) => cursorFor(allKeys().filter((key) => range.includes(key))),
    index(name) {
      return { openKeyCursor: (range) => cursorFor(allKeys().filter((key) => range.includes(entries.get(JSON.stringify(key))[name]))) };
    },
  };

  const sibling = ["project", "user", "sibling"];
  const otherUser = ["project", "other", "baby"];
  const otherProject = ["another", "user", "baby"];
  await cache.writeEventCache(key, initial);
  await cache.writeEventCache(sibling, { events: [], versions: {} });
  await cache.writeEventCache(otherUser, newer);
  await cache.writeEventCache(otherProject, newer);
  assert.deepEqual(await cache.readEventCache(key), initial);
  await cache.pruneUserEventCache("project", "user", ["sibling"]);
  assert.equal(await cache.readEventCache(key), undefined);
  assert.deepEqual(await cache.readEventCache(sibling), { events: [], versions: {} });
  await cache.pruneUserEventCache("project", "user");
  assert.equal(await cache.readEventCache(sibling), undefined);
  assert.deepEqual(await cache.readEventCache(otherUser), newer);
  assert.deepEqual(await cache.readEventCache(otherProject), newer);
  await cache.removeEventCache(otherProject);
  assert.equal(await cache.readEventCache(otherProject), undefined);
  entries.get(JSON.stringify(otherUser)).expiresAt = Date.now() - 1;
  assert.equal(await cache.readEventCache(otherUser), undefined);
  assert.equal(entries.has(JSON.stringify(otherUser)), false);
  await cache.writeEventCache(sibling, initial);
  assert.equal(await cache.readEventCache(sibling), undefined);
  const originalTransaction = db.transaction;
  db.transaction = () => { throw new Error("Storage unavailable"); };
  await cache.writeEventCache(key, initial);
  assert.equal(await cache.readEventCache(key), undefined);
  db.transaction = () => ({ objectStore: () => store }); // never completes
  assert.equal(await cache.readEventCache(key), undefined);
  db.transaction = originalTransaction;

  function makeFeed(options = {}) {
    const shown = [];
    const written = [];
    const calls = [];
    let ready = 0;
    let revoked = 0;
    const feed = new EventFeed({
      readCache: async () => initial,
      show: (events) => shown.push(events),
      writeCache: (snapshot) => written.push(snapshot),
      ready: () => ready++,
      revoked: () => revoked++,
      failed: assert.fail,
      synchronize: (previous) => new Promise((resolve) => calls.push({ previous, resolve })),
      ...options,
    });
    return { feed, calls, written, shown, ready: () => ready, revoked: () => revoked };
  }
  const warm = makeFeed();
  const refresh = warm.feed.refresh();
  await tick();
  assert.equal(warm.ready(), 1);
  assert.deepEqual(warm.shown, [initial.events]);
  assert.equal(warm.calls[0].previous, initial);
  // A mutation and overlapping notifications during the fetch require only one trailing read.
  warm.feed.mutated();
  warm.feed.schedule();
  warm.feed.schedule();
  warm.calls[0].resolve({ events: [], versions: {} });
  await tick();
  assert.equal(warm.calls.length, 2);
  assert.equal(warm.calls[1].previous, initial);
  assert.deepEqual(warm.shown, [initial.events]);
  assert.deepEqual(warm.written, []);
  warm.calls[1].resolve(newer);
  await refresh;
  assert.deepEqual(warm.shown, [initial.events, newer.events]);
  assert.deepEqual(warm.written, [newer]);

  const unchanged = warm.feed.refresh();
  await tick();
  warm.calls[2].resolve(newer);
  await unchanged;
  assert.deepEqual(warm.written, [newer]);
  assert.equal(warm.shown.length, 2);

  const revoked = warm.feed.refresh();
  await tick();
  warm.feed.mutated();
  warm.calls[3].resolve(null);
  await revoked;
  assert.equal(warm.revoked(), 1);
  await warm.feed.refresh();
  assert.equal(warm.calls.length, 4);

  const switched = makeFeed({ readCache: undefined });
  const inFlight = switched.feed.refresh();
  await tick();
  assert.equal(switched.ready(), 0);
  switched.feed.dispose();
  switched.calls[0].resolve(newer);
  await inFlight;
  assert.deepEqual(switched.shown, []);
  assert.deepEqual(switched.written, []);

  let finishRead;
  const loggedOut = makeFeed({ readCache: () => new Promise((resolve) => { finishRead = resolve; }) });
  const loading = loggedOut.feed.refresh();
  await tick();
  loggedOut.feed.dispose();
  finishRead(initial);
  await loading;
  assert.deepEqual(loggedOut.shown, []);
  assert.equal(loggedOut.calls.length, 0);

  console.log("PASS: scoped/expired/unavailable event caches, warm render, mutation and notification races, revocation and stale responses");
} finally {
  await server.close();
}
