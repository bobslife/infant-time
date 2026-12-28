import assert from "node:assert/strict";
import { createServer } from "vite";

process.env.VITE_SUPABASE_URL = "";
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
const storage = new Map([["infant-time-events", "[]"]]);
globalThis.window = { localStorage: {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
} };
try {
  const local = await server.ssrLoadModule("/src/lib/storage/localRepository.ts");
  const { runWidgetAction } = await server.ssrLoadModule("/src/lib/widget/widgetAction.ts");
  const baby = await local.createLocalBaby({ name: "테스트", birthDate: "2026-01-01" });
  const refresh = { action: "refresh", babyId: baby.id, feedIntervalMinutes: 180 };
  const initial = await runWidgetAction(refresh);
  const start = await runWidgetAction({ ...initial, action: "start" });
  assert.ok(start.activeSleepStartedAt);
  const duplicate = await runWidgetAction({ ...initial, action: "start" });
  assert.ok(duplicate.notice);
  assert.equal((await local.listLocalEvents(baby.id)).length, 1);
  const cancel = await runWidgetAction({ ...start, action: "undo" });
  assert.equal(cancel.activeSleepStartedAt, null);
  assert.equal((await local.listLocalEvents(baby.id)).length, 0);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(23, 30, 0, 0);
  const overnight = await local.createLocalEvent({ babyId: baby.id, occurredAt: yesterday.toISOString(),
    eventType: "sleep", note: "밤잠" });
  const active = await runWidgetAction(refresh);
  const wake = await runWidgetAction({ ...active, action: "wake" });
  assert.equal(wake.activeSleepStartedAt, null);
  assert.ok(wake.awakeStartedAt);
  const expired = await runWidgetAction({ ...wake, action: "undo", undo: { ...wake.undo, expires: 0 } });
  assert.ok(expired.notice);
  const undoWake = await runWidgetAction({ ...wake, action: "undo" });
  assert.equal(undoWake.activeSleepStartedAt, overnight.occurredAt);
  assert.equal((await local.listLocalEvents(baby.id))[0].note, "밤잠");
  await local.createLocalBaby({ name: "다른 아기", birthDate: "2025-02-01" });
  await assert.rejects(runWidgetAction({ ...active, action: "wake" }), /profile/);
} finally {
  await server.close();
}
