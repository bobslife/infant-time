import type { EventSummary } from "@infant-time/core/summary";
import type { BabyEvent, BabyProfile } from "@infant-time/shared/types";
import { formatTime } from "@infant-time/core/time";

export type WidgetSummaryPayload = {
  babyId: string;
  babyName: string;
  babyBirthDate: string;
  babyGender: BabyProfile["gender"];
  feedIntervalMinutes: number;
  feedingMl: number;
  breastfeedingMinutes: number;
  sleepMinutes: number;
  lastFeedAt: string | null;
  lastFeedTime: string;
  lastFeedAmountMl: number | null;
  lastFeedingMethod: BabyEvent["feedingMethod"];
  lastBreastLeftMinutes: number | null;
  lastBreastRightMinutes: number | null;
  lastMealAt: string | null;
  lastMealName: string | null;
  lastMealAmountG: number | null;
  lastDiaperAt: string | null;
  mealTotalG: number;
  activeSleepStartedAt: string | null;
  awakeStartedAt: string | null;
  diaperCount: number;
  peeCount: number;
  poopCount: number;
  mealCount: number;
  playMinutes: number;
  medicineCount: number;
  temperatureCount: number;
  lastEventLabel: string;
  lastEventTime: string;
  updatedAt: string;
};

function getEventLabel(event: BabyEvent | null): string {
  if (!event) {
    return "기록 없음";
  }

  const labelMap: Record<string, string> = {
    feed: "수유",
    sleep: "수면",
    diaper: "기저귀",
    pee: "기저귀",
    poop: "기저귀",
    medicine: "약",
    temperature: "체온",
    meal: "이유식",
    bath: "목욕",
    play: "놀이",
    memo: "메모",
  };

  return labelMap[event.eventType] ?? "기록";
}

function getAwakeStartedAt(events: BabyEvent[]): string | null {
  const lastFinishedSleep = events.find((event) => event.eventType === "sleep" && event.endedAt);
  return lastFinishedSleep?.endedAt ?? null;
}

function getLastMealName(events: BabyEvent[], lastMealAt: string | null): string | null {
  const lastMeal = events.find(
    (event) => event.eventType === "meal" && (!lastMealAt || event.occurredAt === lastMealAt),
  );
  const mealName = lastMeal?.mealName?.trim();
  return mealName || null;
}

function getLastDiaperAt(events: BabyEvent[]): string | null {
  const lastDiaper = events
    .filter((event) => ["diaper", "pee", "poop"].includes(event.eventType))
    .reduce<BabyEvent | null>((latest, event) => {
      if (!latest || Date.parse(event.occurredAt) > Date.parse(latest.occurredAt)) {
        return event;
      }
      return latest;
    }, null);

  return lastDiaper?.occurredAt ?? null;
}

function isToday(value: string): boolean {
  const date = new Date(value);
  const today = new Date();
  return date.getFullYear() === today.getFullYear()
    && date.getMonth() === today.getMonth()
    && date.getDate() === today.getDate();
}

export function buildWidgetSummary(
  summary: EventSummary,
  events: BabyEvent[],
  baby: BabyProfile,
  feedIntervalMinutes: number,
) {
  const latestEvent = events[0] ?? null;
  const legacyDiaperEvents = events.filter((event) => event.eventType === "diaper" && isToday(event.occurredAt));

  return {
    babyId: baby.id,
    babyName: baby.name,
    babyBirthDate: baby.birthDate,
    babyGender: baby.gender,
    feedIntervalMinutes,
    feedingMl: summary.todayFeedTotalMl,
    breastfeedingMinutes: summary.todayBreastMinutes,
    sleepMinutes: summary.todaySleepMinutes,
    lastFeedAt: summary.lastFeedAt,
    lastFeedTime: summary.lastFeedAt ? formatTime(summary.lastFeedAt) : "-",
    lastFeedAmountMl: summary.lastFeedAmountMl,
    lastFeedingMethod: summary.lastFeedingMethod,
    lastBreastLeftMinutes: summary.lastBreastLeftMinutes,
    lastBreastRightMinutes: summary.lastBreastRightMinutes,
    lastMealAt: summary.lastMealAt,
    lastMealName: getLastMealName(events, summary.lastMealAt),
    lastMealAmountG: summary.lastMealAmountG,
    lastDiaperAt: getLastDiaperAt(events),
    mealTotalG: summary.todayMealTotalG,
    activeSleepStartedAt: summary.activeSleepStartedAt,
    awakeStartedAt: summary.activeSleepStartedAt ? null : getAwakeStartedAt(events),
    diaperCount: summary.todayDiaperCount,
    peeCount: summary.todayPeeCount + legacyDiaperEvents.filter((event) => event.diaperType === "wet" || event.diaperType === "both").length,
    poopCount: summary.todayPoopCount + legacyDiaperEvents.filter((event) => event.diaperType === "dirty" || event.diaperType === "both").length,
    mealCount: summary.todayMealCount,
    playMinutes: summary.todayPlayMinutes,
    medicineCount: summary.todayMedicineCount,
    temperatureCount: summary.todayTemperatureCount,
    lastEventLabel: getEventLabel(latestEvent),
    lastEventTime: latestEvent ? formatTime(latestEvent.occurredAt) : "-",
    updatedAt: new Date().toISOString(),
  } satisfies WidgetSummaryPayload;
}
