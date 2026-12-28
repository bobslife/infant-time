import type { BabyEvent } from "@infant-time/shared/types";

export function sleepForDay(events: BabyEvent[], start: Date, end: Date, now: Date) {
  let count = 0;
  let minutes = 0;
  for (const event of events) {
    if (event.eventType !== "sleep") continue;
    const from = Date.parse(event.occurredAt);
    const until = event.endedAt ? Date.parse(event.endedAt) : now.getTime();
    if (from >= end.getTime() || (from < start.getTime() && until <= start.getTime())) continue;
    count++;
    const duration = Math.min(until, end.getTime()) - Math.max(from, start.getTime());
    minutes += Math.max(0, Math.round(duration / 60000));
  }
  return { count, minutes };
}
