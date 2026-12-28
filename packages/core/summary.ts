import type { BabyEvent, CreateEventInput, PoopAmount, PoopColor } from "@infant-time/shared/types";
import { sleepForDay } from "./sleepForDay";

export interface EventSummary {
  lastFeedAt: string | null;
  lastFeedAmountMl: number | null;
  lastFeedingMethod: BabyEvent["feedingMethod"];
  lastBreastLeftMinutes: number | null;
  lastBreastRightMinutes: number | null;
  lastMealAt: string | null;
  lastMealAmountG: number | null;
  lastPoopAt: string | null;
  lastPoopAmount: PoopAmount | null;
  lastPoopColor: PoopColor | null;
  todayFeedCount: number;
  todayFeedTotalMl: number;
  todayBreastMinutes: number;
  todayMealCount: number;
  todayMealTotalG: number;
  todaySleepCount: number;
  todaySleepMinutes: number;
  todayPeeCount: number;
  todayPoopCount: number;
  todayDiaperCount: number;
  todayMedicineCount: number;
  todayTemperatureCount: number;
  todayBathCount: number;
  todayPlayCount: number;
  todayPlayMinutes: number;
  latestTemperatureC: number | null;
  activeSleepStartedAt: string | null;
  latestFeedGapMinutes: number | null;
}

export interface DailyEventSummary {
  feedCount: number;
  feedTotalMl: number;
  breastMinutes: number;
  mealCount: number;
  mealTotalG: number;
  sleepCount: number;
  sleepMinutes: number;
  peeCount: number;
  poopCount: number;
  diaperCount: number;
  medicineCount: number;
  temperatureCount: number;
  bathCount: number;
  playCount: number;
  playMinutes: number;
}

function getEventDurationMinutes(event: BabyEvent, now = new Date()): number {
  const start = new Date(event.occurredAt).getTime();
  const end = event.endedAt ? new Date(event.endedAt).getTime() : now.getTime();

  return Math.max(0, Math.round((end - start) / 60000));
}

function getBreastMinutes(event: BabyEvent): number {
  if (event.eventType !== "feed" || (event.feedingMethod ?? "bottle") !== "breast") {
    return 0;
  }

  return (event.breastLeftMinutes ?? 0) + (event.breastRightMinutes ?? 0);
}

function startOfNextLocalDay(date: Date): Date {
  const nextDay = new Date(date);
  nextDay.setHours(0, 0, 0, 0);
  nextDay.setDate(nextDay.getDate() + 1);
  return nextDay;
}

export function splitSleepInputByLocalMidnight(input: CreateEventInput): CreateEventInput[] {
  if (input.eventType !== "sleep" || !input.endedAt) {
    return [input];
  }

  const sleepStart = new Date(input.occurredAt);
  const sleepEnd = new Date(input.endedAt);

  if (sleepEnd.getTime() <= sleepStart.getTime()) {
    return [input];
  }

  const segments: CreateEventInput[] = [];
  let segmentStart = sleepStart;
  let segmentEnd = startOfNextLocalDay(segmentStart);

  while (segmentEnd.getTime() < sleepEnd.getTime()) {
    if (segmentEnd.getTime() > segmentStart.getTime()) {
      segments.push({
        ...input,
        occurredAt: segmentStart.toISOString(),
        endedAt: segmentEnd.toISOString(),
      });
    }

    segmentStart = segmentEnd;
    segmentEnd = startOfNextLocalDay(segmentStart);
  }

  if (sleepEnd.getTime() > segmentStart.getTime()) {
    segments.push({
      ...input,
      occurredAt: segmentStart.toISOString(),
      endedAt: sleepEnd.toISOString(),
    });
  }

  return segments.length > 0 ? segments : [input];
}

export function buildDailySummary(events: BabyEvent[], date: string): DailyEventSummary {
  const targetStart = new Date(`${date}T00:00:00`);
  const targetEnd = new Date(targetStart);
  targetEnd.setDate(targetEnd.getDate() + 1);

  const dayEvents = events.filter((event) => {
    const occurred = new Date(event.occurredAt).getTime();
    return occurred >= targetStart.getTime() && occurred < targetEnd.getTime();
  });

  const feedEvents = dayEvents.filter((event) => event.eventType === "feed");
  const mealEvents = dayEvents.filter((event) => event.eventType === "meal");
  const sleep = sleepForDay(events, targetStart, targetEnd, new Date());
  const playEvents = dayEvents.filter((event) => event.eventType === "play");

  return {
    feedCount: feedEvents.length,
    feedTotalMl: feedEvents.reduce(
      (total, event) =>
        total + ((event.feedingMethod ?? "bottle") === "bottle" ? event.amountMl ?? 0 : 0),
      0,
    ),
    breastMinutes: feedEvents.reduce((total, event) => total + getBreastMinutes(event), 0),
    mealCount: mealEvents.length,
    mealTotalG: mealEvents.reduce((total, event) => total + (event.mealAmountG ?? 0), 0),
    sleepCount: sleep.count,
    sleepMinutes: sleep.minutes,
    peeCount: dayEvents.filter((event) => event.eventType === "pee").length,
    poopCount: dayEvents.filter((event) => event.eventType === "poop").length,
    diaperCount: dayEvents.filter((event) => ["diaper", "pee", "poop"].includes(event.eventType)).length,
    medicineCount: dayEvents.filter((event) => event.eventType === "medicine").length,
    temperatureCount: dayEvents.filter((event) => event.eventType === "temperature").length,
    bathCount: dayEvents.filter((event) => event.eventType === "bath").length,
    playCount: playEvents.length,
    playMinutes: playEvents.reduce((total, event) => total + getEventDurationMinutes(event), 0),
  };
}

export function buildSummary(events: BabyEvent[], now = new Date()): EventSummary {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const todayEvents = events.filter(
    (event) => new Date(event.occurredAt).getTime() >= today.getTime() && new Date(event.occurredAt).getTime() < tomorrow.getTime(),
  );

  const feedEvents = events.filter((event) => event.eventType === "feed");
  const mealEvents = events.filter((event) => event.eventType === "meal");
  const todayFeedEvents = todayEvents.filter((event) => event.eventType === "feed");
  const todayMealEvents = todayEvents.filter((event) => event.eventType === "meal");
  const poopEvents = events.filter((event) => event.eventType === "poop");
  const sleep = sleepForDay(events, today, tomorrow, now);
  const playEvents = todayEvents.filter((event) => event.eventType === "play");
  const activeSleep = events.find((event) => event.eventType === "sleep" && !event.endedAt) ?? null;
  const temperatureEvents = events.filter((event) => event.eventType === "temperature");

  const lastFeedAt = feedEvents[0]?.occurredAt ?? null;
  const lastMealAt = mealEvents[0]?.occurredAt ?? null;
  const lastPoopAt = poopEvents[0]?.occurredAt ?? null;

  let latestFeedGapMinutes: number | null = null;
  if (feedEvents.length >= 2) {
    const latest = new Date(feedEvents[0].occurredAt).getTime();
    const previous = new Date(feedEvents[1].occurredAt).getTime();
    latestFeedGapMinutes = Math.round((latest - previous) / 60000);
  }

  return {
    lastFeedAt,
    lastFeedAmountMl: feedEvents[0]?.amountMl ?? null,
    lastFeedingMethod: feedEvents[0] ? feedEvents[0].feedingMethod ?? "bottle" : null,
    lastBreastLeftMinutes: feedEvents[0]?.breastLeftMinutes ?? null,
    lastBreastRightMinutes: feedEvents[0]?.breastRightMinutes ?? null,
    lastMealAt,
    lastMealAmountG: mealEvents[0]?.mealAmountG ?? null,
    lastPoopAt,
    lastPoopAmount: poopEvents[0]?.poopAmount ?? null,
    lastPoopColor: poopEvents[0]?.poopColor ?? null,
    todayFeedCount: todayFeedEvents.length,
    todayFeedTotalMl: todayFeedEvents.reduce(
      (total, event) =>
        total + ((event.feedingMethod ?? "bottle") === "bottle" ? event.amountMl ?? 0 : 0),
      0,
    ),
    todayBreastMinutes: todayFeedEvents.reduce((total, event) => total + getBreastMinutes(event), 0),
    todayMealCount: todayMealEvents.length,
    todayMealTotalG: todayMealEvents.reduce((total, event) => total + (event.mealAmountG ?? 0), 0),
    todaySleepCount: sleep.count,
    todaySleepMinutes: sleep.minutes,
    todayPeeCount: todayEvents.filter((event) => event.eventType === "pee").length,
    todayPoopCount: todayEvents.filter((event) => event.eventType === "poop").length,
    todayDiaperCount: todayEvents.filter((event) => ["diaper", "pee", "poop"].includes(event.eventType)).length,
    todayMedicineCount: todayEvents.filter((event) => event.eventType === "medicine").length,
    todayTemperatureCount: todayEvents.filter((event) => event.eventType === "temperature").length,
    todayBathCount: todayEvents.filter((event) => event.eventType === "bath").length,
    todayPlayCount: playEvents.length,
    todayPlayMinutes: playEvents.reduce((total, event) => total + getEventDurationMinutes(event), 0),
    latestTemperatureC: temperatureEvents[0]?.temperatureC ?? null,
    activeSleepStartedAt: activeSleep?.occurredAt ?? null,
    latestFeedGapMinutes,
  };
}
