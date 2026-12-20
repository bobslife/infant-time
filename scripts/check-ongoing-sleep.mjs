import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
const storage = new Map();
const originalWindow = globalThis.window;
globalThis.window = { localStorage: {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
} };
try {
  const { buildSummary, buildDailySummary, splitSleepInputByLocalMidnight } =
    await server.ssrLoadModule("/src/features/events/useEvents.ts");
  const local = await server.ssrLoadModule("/src/lib/storage/localRepository.ts");
  const remote = await server.ssrLoadModule("/src/lib/storage/supabaseRepository.ts");
  const babyId = "sleep-test";
  const original = await local.createLocalEvent({
    babyId, eventType: "sleep", occurredAt: "2024-03-02T00:05", note: "밤잠",
  });
  const input = {
    ...original, occurredAt: "2024-03-01T23:45", expectedSleepStart: original.occurredAt, endedAt: null,
  };
  assert.equal(splitSleepInputByLocalMidnight(input).length, 1);
  const updated = await local.updateLocalEvent(input);
  const saved = await local.listLocalEvents(babyId);
  assert.equal(saved.length, 1);
  assert.equal(updated.id, original.id);
  assert.equal(saved[0].note, "밤잠");
  assert.equal(saved[0].endedAt, null);
  assert.equal(Date.parse(saved[0].occurredAt), Date.parse(input.occurredAt));
  const summary = buildSummary(saved, new Date("2024-03-02T01:20"));
  assert.equal(summary.activeSleepStartedAt, updated.occurredAt);
  assert.equal(summary.todaySleepMinutes, 80);
  assert.equal(summary.todaySleepCount, 1);
  assert.equal(buildDailySummary(saved, "2024-03-01").sleepMinutes, 15);
  await assert.rejects(local.updateLocalEvent(input), /상태가 바뀌었어요/);
  const wake = { ...updated, expectedSleepStart: updated.occurredAt, endedAt: "2024-03-02T01:20" };
  const parts = splitSleepInputByLocalMidnight(wake);
  assert.equal(parts.length, 2);
  assert.equal(parts[0].endedAt, parts[1].occurredAt);
  assert.equal(buildDailySummary(parts, "2024-03-02").sleepMinutes, 80);
  await local.updateLocalEvent(wake);
  await assert.rejects(local.updateLocalEvent({ ...wake, endedAt: null }), /상태가 바뀌었어요/);

  const filters = {};
  const client = {
    from: () => client, update: () => client, select: () => client,
    eq(key, value) { filters[key] = value; return client; },
    is(key, value) { filters[key] = value; return client; },
    single: async () => ({ data: null, error: { code: "PGRST116" } }),
  };
  await assert.rejects(remote.updateSupabaseEvent(client, input), /상태가 바뀌었어요/);
  assert.deepEqual(filters, {
    id: original.id, baby_id: babyId, event_type: "sleep", ended_at: null, occurred_at: original.occurredAt,
  });
  console.log("PASS: ongoing sleep, midnight totals, wake split, stale edits and remote filters");
} finally {
  globalThis.window = originalWindow;
  await server.close();
}
