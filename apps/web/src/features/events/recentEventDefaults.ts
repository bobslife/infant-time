import type {
  BabyEvent,
  DiaperType,
  MealReaction,
  PoopAmount,
  PoopColor,
  TemperatureLocation,
} from "@infant-time/shared/types";

export interface RecentEventDefaults {
  bottleAmountMl: number;
  hasBottleAmount: boolean;
  diaperType: DiaperType;
  poopAmount: PoopAmount;
  poopColor: PoopColor;
  hasDiaper: boolean;
  medicineName: string;
  medicineDose: string;
  hasMedicine: boolean;
  temperatureLocation: TemperatureLocation;
  hasTemperatureLocation: boolean;
  mealName: string;
  mealAmountG: number | "";
  mealReaction: MealReaction;
  hasMeal: boolean;
}

export function getRecentEventDefaults(events: BabyEvent[]): RecentEventDefaults {
  // The input screen passes the newest-first snapshot from useEvents.
  const bottle = events.find(
    (event) =>
      event.eventType === "feed" &&
      (event.feedingMethod ?? "bottle") === "bottle" &&
      event.amountMl !== null &&
      event.amountMl !== undefined,
  );
  const diaper = events.find((event) =>
    event.eventType === "diaper" || event.eventType === "pee" || event.eventType === "poop"
  );
  const medicine = events.find((event) => event.eventType === "medicine");
  const temperature = events.find((event) => event.eventType === "temperature");
  const meal = events.find((event) => event.eventType === "meal");

  const diaperType: DiaperType =
    diaper?.eventType === "pee"
      ? "wet"
      : diaper?.eventType === "poop"
        ? "dirty"
        : diaper?.diaperType ?? "wet";

  return {
    bottleAmountMl: bottle?.amountMl ?? 120,
    hasBottleAmount: Boolean(bottle),
    diaperType,
    poopAmount: diaper?.poopAmount ?? "normal",
    poopColor: diaper?.poopColor ?? "ocher",
    hasDiaper: Boolean(diaper),
    medicineName: medicine?.medicineName?.trim() ?? "",
    medicineDose: medicine?.medicineDose?.trim() ?? "",
    hasMedicine: Boolean(medicine?.medicineName?.trim() || medicine?.medicineDose?.trim()),
    temperatureLocation: temperature?.temperatureLocation ?? "forehead",
    hasTemperatureLocation: Boolean(temperature?.temperatureLocation),
    mealName: meal?.mealName?.trim() ?? "",
    mealAmountG: meal?.mealAmountG ?? "",
    mealReaction: meal?.mealReaction ?? "good",
    hasMeal: Boolean(meal),
  };
}
