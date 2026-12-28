import { buildSummary } from "@infant-time/core/summary";
import type { BabyEvent, BabyProfile } from "@infant-time/shared/types";
import { getSupabaseClient } from "@infant-time/supabase/client";
import * as local from "@infant-time/core/localRepository";
import { createSupabaseEvent, listSupabaseBabies, listWidgetEvents } from "@infant-time/supabase/supabaseRepository";
import { buildWidgetSummary } from "./summary";

type Receipt = {
  id: string;
  occurredAt: string;
  endedAt: string | null;
  expires: number;
};

type Request = {
  action: "refresh" | "start" | "wake" | "undo";
  babyId?: string;
  babyName: string;
  babyBirthDate?: string;
  activeSleepStartedAt?: string;
  awakeStartedAt?: string;
  feedIntervalMinutes: number;
  undo?: Receipt;
};

function matches(baby: BabyProfile, request: Request) {
  return request.babyId ? baby.id === request.babyId :
    baby.name === request.babyName && baby.birthDate === request.babyBirthDate;
}

const instant = (value?: string | null) => value ? Date.parse(value) : null;

export async function runWidgetAction(request: Request) {
  const client = getSupabaseClient();
  const session = (await client?.auth.getSession())?.data.session;
  const remote = session ? client : null;
  const userId = session?.user.id ?? local.localUser.id;
  const babies = remote ? await listSupabaseBabies(remote, userId) : await local.listLocalBabies();
  const selected = remote ? window.localStorage.getItem(`infant-time-selected-baby-${userId}`) :
    await local.getSelectedLocalBabyId();
  const baby = babies.find(item => item.id === selected) ?? babies[0];
  if (!baby || !matches(baby, request)) throw new Error("profile");
  const babyId = baby.id;
  let interval = request.feedIntervalMinutes;
  if (remote && request.action === "refresh") {
    const { data } = await remote.from("feeding_reminder_settings").select("interval_minutes")
      .eq("baby_id", babyId).eq("user_id", userId).maybeSingle();
    if (data && data.interval_minutes > 0) interval = data.interval_minutes;
  }
  const events = remote ? await listWidgetEvents(remote, babyId) : await local.listLocalEvents(babyId);
  const sleeps = events.filter(event => event.eventType === "sleep");
  const active = sleeps.find(event => !event.endedAt);
  const latest = active ?? sleeps[0];
  const snapshot = (undo?: Receipt, notice?: string) => ({
    ...buildWidgetSummary(buildSummary(events), events, baby, interval), undo, notice,
  });
  if (request.action === "refresh") {
    const receipt = request.undo;
    return snapshot(receipt && receipt.expires > Date.now() && receipt.id === latest?.id
      && instant(receipt.endedAt) === instant(latest.endedAt) ? receipt : undefined);
  }
  const stale = () => snapshot(undefined, "상태 변경됨");
  if (sleeps.filter(event => !event.endedAt).length > 1) return stale();

  // Keep one event ID through wake and undo. Daily summaries clip its interval at midnight.
  async function change(event: BabyEvent, remove: boolean, end: string | null) {
    if (remote) {
      const table = remote.from("events");
      let query = (remove ? table.delete() : table.update({ ended_at: end }))
        .eq("baby_id", babyId).eq("event_type", "sleep").eq("id", event.id)
        .eq("occurred_at", event.occurredAt);
      query = event.endedAt ? query.eq("ended_at", event.endedAt) : query.is("ended_at", null);
      if (remove) query = query.eq("user_id", userId).is("note", null);
      const { data, error } = await query.select("id").single();
      if (error || !data) throw new Error("conflict");
    } else if (remove) {
      await local.deleteLocalEvent(event.id);
    } else {
      await local.updateLocalEvent({ ...event, note: event.note ?? undefined, endedAt: end,
        expectedSleepStart: event.endedAt ? undefined : event.occurredAt });
    }
    if (remove) events.splice(events.indexOf(event), 1);
    else event.endedAt = end;
  }

  const now = new Date().toISOString();
  let changed: BabyEvent;
  switch (request.action) {
    case "start": {
      if (active || instant(latest?.endedAt) !== instant(request.awakeStartedAt)
        || (latest?.endedAt && Date.parse(latest.endedAt) > Date.now())) return stale();
      const input = { babyId, eventType: "sleep" as const, occurredAt: now };
      changed = remote ? await createSupabaseEvent(remote, userId, input) : await local.createLocalEvent(input);
      events.unshift(changed);
      break;
    }
    case "wake":
      if (!active || instant(active.occurredAt) !== instant(request.activeSleepStartedAt)
        || Date.parse(active.occurredAt) >= Date.now()) return stale();
      await change(active, false, now);
      changed = active;
      break;
    case "undo": {
      const undo = request.undo;
      if (!undo || Date.now() > undo.expires || !latest || latest.id !== undo.id
        || instant(latest.occurredAt) !== instant(undo.occurredAt) || instant(latest.endedAt) !== instant(undo.endedAt)
        || (!undo.endedAt && (latest.note || latest.userId !== userId))) return stale();
      await change(latest, !undo.endedAt, null);
      return snapshot();
    }
    default: throw new Error("action");
  }
  return snapshot({ id: changed.id, occurredAt: changed.occurredAt,
    endedAt: changed.endedAt ?? null, expires: Date.now() + 60000 });
}
