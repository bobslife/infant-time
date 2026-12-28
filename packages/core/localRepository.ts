import {
  AppUser,
  BabyEvent,
  BabyProfile,
  CreateBabyInput,
  CreateEventInput,
  GrowthRecord,
  JoinBabyInput,
  UpdateBabyInput,
  UpdateEventInput,
} from "@infant-time/shared/types";
import { mockEvents } from "./mockEvents";

const EVENTS_STORAGE_KEY = "infant-time-events";
const BABIES_STORAGE_KEY = "infant-time-babies";
const SELECTED_BABY_STORAGE_KEY = "infant-time-selected-baby";
const LOCAL_USER_ID = "local-user";

export const localUser: AppUser = {
  id: LOCAL_USER_ID,
  name: "로컬 사용자",
  email: "local-preview@infant-time.local",
  isLocal: true,
};

function sortDescending(events: BabyEvent[]): BabyEvent[] {
  return [...events].sort(
    (left, right) =>
      new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime(),
  );
}

function readEvents(): BabyEvent[] {
  const saved = window.localStorage.getItem(EVENTS_STORAGE_KEY);

  if (!saved) {
    window.localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(mockEvents));
    return sortDescending(mockEvents);
  }

  const parsed = JSON.parse(saved) as BabyEvent[];
  return sortDescending(
    parsed.map((event) => ({
      ...event,
      feedingMethod:
        event.eventType === "feed" ? event.feedingMethod ?? "bottle" : event.feedingMethod,
    })),
  );
}

function writeEvents(events: BabyEvent[]) {
  window.localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(sortDescending(events)));
}

function readBabies(): BabyProfile[] {
  const saved = window.localStorage.getItem(BABIES_STORAGE_KEY);

  if (!saved) {
    return [];
  }

  const parsed = JSON.parse(saved) as BabyProfile[];
  return parsed.map((baby) => ({
    ...baby,
    gender: baby.gender ?? "girl",
  }));
}

function writeBabies(babies: BabyProfile[]) {
  window.localStorage.setItem(BABIES_STORAGE_KEY, JSON.stringify(babies));
}

function generateInviteCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const existingCodes = new Set(readBabies().map((baby) => baby.inviteCode));

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = Array.from({ length: 8 }, () =>
      alphabet[Math.floor(Math.random() * alphabet.length)],
    ).join("");

    if (!existingCodes.has(code)) {
      return code;
    }
  }

  return crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase();
}

export async function listLocalBabies(): Promise<BabyProfile[]> {
  return readBabies();
}

export async function getSelectedLocalBabyId(): Promise<string | null> {
  return window.localStorage.getItem(SELECTED_BABY_STORAGE_KEY);
}

export async function setSelectedLocalBabyId(babyId: string): Promise<void> {
  window.localStorage.setItem(SELECTED_BABY_STORAGE_KEY, babyId);
}

export async function createLocalBaby(input: CreateBabyInput): Promise<BabyProfile> {
  const baby: BabyProfile = {
    id: crypto.randomUUID(),
    ownerId: LOCAL_USER_ID,
    name: input.name,
    birthDate: input.birthDate,
    gender: input.gender ?? "girl",
    inviteCode: generateInviteCode(),
    createdAt: new Date().toISOString(),
  };

  writeBabies([...readBabies(), baby]);
  await setSelectedLocalBabyId(baby.id);
  return baby;
}

export async function updateLocalBaby(input: UpdateBabyInput): Promise<BabyProfile> {
  const babies = readBabies();
  const current = babies.find((baby) => baby.id === input.id);

  if (!current) {
    throw new Error("수정할 아기 정보를 찾지 못했습니다.");
  }

  const updated: BabyProfile = {
    ...current,
    name: input.name,
    birthDate: input.birthDate,
    gender: input.gender,
  };

  writeBabies(babies.map((baby) => (baby.id === input.id ? updated : baby)));
  return updated;
}

export async function joinLocalBaby(input: JoinBabyInput): Promise<BabyProfile> {
  const inviteCode = input.inviteCode.trim().toUpperCase();
  const baby = readBabies().find((item) => item.inviteCode === inviteCode);

  if (!baby) {
    throw new Error("해당 아기 코드를 찾지 못했습니다.");
  }

  await setSelectedLocalBabyId(baby.id);
  return baby;
}

export async function listLocalEvents(babyId: string): Promise<BabyEvent[]> {
  return readEvents().filter((event) => event.babyId === babyId);
}

export function listLocalGrowthRecords(babyId: string): GrowthRecord[] {
  const saved = window.localStorage.getItem(`infant-time-growth-${babyId}`);
  return saved ? JSON.parse(saved) as GrowthRecord[] : [];
}

export function writeLocalGrowthRecords(babyId: string, records: GrowthRecord[]) {
  window.localStorage.setItem(`infant-time-growth-${babyId}`, JSON.stringify(records));
}

export async function createLocalEvent(input: CreateEventInput): Promise<BabyEvent> {
  const nextEvent: BabyEvent = {
    id: crypto.randomUUID(),
    userId: LOCAL_USER_ID,
    babyId: input.babyId,
    eventType: input.eventType,
    occurredAt: new Date(input.occurredAt).toISOString(),
    endedAt: input.endedAt ? new Date(input.endedAt).toISOString() : null,
    amountMl: input.amountMl ?? null,
    feedingMethod: input.eventType === "feed" ? input.feedingMethod ?? "bottle" : null,
    breastLeftMinutes: input.breastLeftMinutes ?? null,
    breastRightMinutes: input.breastRightMinutes ?? null,
    diaperType: input.diaperType ?? null,
    poopAmount: input.poopAmount ?? null,
    poopColor: input.poopColor ?? null,
    medicineName: input.medicineName ?? null,
    medicineDose: input.medicineDose ?? null,
    medicineNextAt: input.medicineNextAt ? new Date(input.medicineNextAt).toISOString() : null,
    temperatureC: input.temperatureC ?? null,
    temperatureLocation: input.temperatureLocation ?? null,
    mealStage: input.eventType === "meal" ? input.mealStage ?? null : null,
    mealToppings: input.eventType === "meal" ? input.mealToppings ?? [] : [],
    mealName: input.mealName ?? null,
    mealAmountG: input.mealAmountG ?? null,
    mealReaction: input.mealReaction ?? null,
    note: input.note,
    createdAt: new Date().toISOString(),
  };

  const events = readEvents();
  writeEvents([nextEvent, ...events]);
  return nextEvent;
}

export async function updateLocalEvent(input: UpdateEventInput): Promise<BabyEvent> {
  const events = readEvents();
  const current = events.find((event) => event.id === input.id);

  if (!current) {
    throw new Error("수정할 기록을 찾지 못했습니다.");
  }

  if (input.expectedSleepStart && (current.eventType !== "sleep" || current.endedAt ||
    current.babyId !== input.babyId || Date.parse(current.occurredAt) !== Date.parse(input.expectedSleepStart))) {
    throw new Error("수면 상태가 바뀌었어요. 기록 화면을 다시 열어 주세요.");
  }

  const updated: BabyEvent = {
    ...current,
    babyId: input.babyId,
    eventType: input.eventType,
    occurredAt: new Date(input.occurredAt).toISOString(),
    endedAt: input.endedAt ? new Date(input.endedAt).toISOString() : null,
    amountMl: input.amountMl ?? null,
    feedingMethod: input.eventType === "feed" ? input.feedingMethod ?? "bottle" : null,
    breastLeftMinutes: input.breastLeftMinutes ?? null,
    breastRightMinutes: input.breastRightMinutes ?? null,
    diaperType: input.diaperType ?? null,
    poopAmount: input.poopAmount ?? null,
    poopColor: input.poopColor ?? null,
    medicineName: input.medicineName ?? null,
    medicineDose: input.medicineDose ?? null,
    medicineNextAt: input.medicineNextAt ? new Date(input.medicineNextAt).toISOString() : null,
    temperatureC: input.temperatureC ?? null,
    temperatureLocation: input.temperatureLocation ?? null,
    mealStage: input.eventType === "meal" ? input.mealStage ?? null : null,
    mealToppings: input.eventType === "meal" ? input.mealToppings ?? [] : [],
    mealName: input.mealName ?? null,
    mealAmountG: input.mealAmountG ?? null,
    mealReaction: input.mealReaction ?? null,
    note: input.note,
  };

  writeEvents(events.map((event) => (event.id === input.id ? updated : event)));
  return updated;
}

export async function deleteLocalEvent(eventId: string): Promise<void> {
  writeEvents(readEvents().filter((event) => event.id !== eventId));
}

export async function deleteLocalAccount(): Promise<void> {
  window.localStorage.removeItem(EVENTS_STORAGE_KEY);
  window.localStorage.removeItem(BABIES_STORAGE_KEY);
  window.localStorage.removeItem(SELECTED_BABY_STORAGE_KEY);
}
