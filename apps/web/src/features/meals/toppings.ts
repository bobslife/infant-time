import type { BabyEvent, MealStage } from "@infant-time/shared/types";

export const mealStages: Array<{ value: MealStage; label: string }> = [
  { value: "early", label: "초기" },
  { value: "middle", label: "중기" },
  { value: "late", label: "후기" },
];

interface MealTopping {
  id: string;
  label: string;
  stage: MealStage;
  icon?: string;
}

// Stages only control which presets appear in the picker.
// Keep recorded custom IDs so the presets also match existing meals.
export const mealToppings: readonly MealTopping[] = [
  { id: "rice", label: "쌀", stage: "early" },
  { id: "oat", label: "오트밀", stage: "early" },
  { id: "zucchini", label: "애호박", stage: "early" },
  { id: "beef", label: "소고기", stage: "early" },
  { id: "potato", label: "감자", stage: "early" },
  { id: "pumpkin", label: "단호박", stage: "early" },
  { id: "carrot", label: "당근", stage: "early" },
  { id: "broccoli", label: "브로콜리", stage: "early" },
  { id: "custom:청경채", label: "청경채", stage: "early", icon: "bok-choy" },
  { id: "custom:사과", label: "사과", stage: "early", icon: "apple" },
  { id: "custom:오이", label: "오이", stage: "early", icon: "cucumber" },
  { id: "chicken", label: "닭고기", stage: "middle" },
  { id: "tofu", label: "두부", stage: "middle" },
  { id: "spinach", label: "시금치", stage: "middle" },
  { id: "cabbage", label: "양배추", stage: "middle" },
  { id: "custom:현미", label: "현미", stage: "middle", icon: "brown-rice" },
  { id: "custom:적채", label: "적채", stage: "middle", icon: "red-cabbage" },
  { id: "custom:퀴노아", label: "퀴노아", stage: "middle", icon: "quinoa" },
  { id: "custom:아욱", label: "아욱", stage: "middle", icon: "mallow" },
  { id: "custom:완두콩", label: "완두콩", stage: "middle", icon: "peas" },
  { id: "custom:고구마", label: "고구마", stage: "middle", icon: "sweet-potato" },
  { id: "custom:비트", label: "비트", stage: "middle", icon: "beet" },
  { id: "custom:흑미", label: "흑미", stage: "middle", icon: "black-rice" },
  { id: "custom:토마토", label: "토마토", stage: "middle", icon: "tomato" },
  { id: "custom:치즈", label: "치즈", stage: "middle", icon: "cheese" },
  { id: "egg", label: "달걀", stage: "late" },
  { id: "fish", label: "생선", stage: "late" },
  { id: "mushroom", label: "버섯", stage: "late" },
  { id: "onion", label: "양파", stage: "late" },
  { id: "custom:보리", label: "보리", stage: "late", icon: "barley" },
  { id: "custom:무", label: "무", stage: "late", icon: "radish" },
  { id: "custom:바나나", label: "바나나", stage: "late", icon: "banana" },
  { id: "custom:분유", label: "분유", stage: "late", icon: "formula" },
  { id: "custom:요거트", label: "요거트", stage: "late", icon: "yogurt" },
  { id: "custom:땅콩버터", label: "땅콩버터", stage: "late", icon: "peanut-butter" },
  { id: "custom:쌀가루", label: "쌀가루", stage: "late", icon: "rice-flour" },
];

export function isMealStage(value: unknown): value is MealStage {
  return mealStages.some((stage) => stage.value === value);
}

export function getStageToppings(stage: MealStage) {
  const index = mealStages.findIndex((item) => item.value === stage);
  return mealToppings.filter((item) => mealStages.findIndex((entry) => entry.value === item.stage) <= index);
}

export function normalizeToppingId(id: string): string {
  return id === "custom:적재" ? "custom:적채" : id;
}

export function getTopping(id: string) {
  return mealToppings.find((item) => item.id === normalizeToppingId(id));
}

export function getToppingIconPath(topping: MealTopping): string {
  return `/icons/toppings/${topping.icon ?? topping.id}.svg`;
}

const CUSTOM_TOPPING_PREFIX = "custom:";
export const MAX_TOPPING_NAME_LENGTH = 30;
export const MAX_TOPPINGS = 32;

export function getToppingLabel(id: string): string {
  return id.startsWith(CUSTOM_TOPPING_PREFIX)
    ? id.slice(CUSTOM_TOPPING_PREFIX.length)
    : getTopping(id)?.label ?? id;
}

export function createCustomToppingId(name: string): string {
  const normalized = name.normalize("NFC").trim().replace(/\s+/g, " ");
  if (!normalized || normalized.length > MAX_TOPPING_NAME_LENGTH) {
    throw new Error(`재료 이름을 1~${MAX_TOPPING_NAME_LENGTH}자로 입력해 주세요`);
  }
  const existing = mealToppings.find((item) => item.label === normalized);
  return existing?.id ?? normalizeToppingId(`${CUSTOM_TOPPING_PREFIX}${normalized}`);
}

export function getMealCombination(ids: readonly string[]) {
  return ids.map(getToppingLabel).join(" · ");
}

const stageKey = (babyId: string) => `infant-time-meal-stage-${babyId}`;
export function getRememberedMealStage(babyId: string, events: BabyEvent[]): MealStage {
  const latest = events
    .filter((event) => event.babyId === babyId && isMealStage(event.mealStage))
    .sort(
      (left, right) =>
        new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime(),
    )[0];

  if (latest?.mealStage) {
    return latest.mealStage;
  }

  try {
    const saved = window.localStorage.getItem(stageKey(babyId));
    if (isMealStage(saved)) return saved;
  } catch { /* Storage can be unavailable in private browsing or SSR. */ }
  return "early";
}

export function rememberMealStage(babyId: string, stage: MealStage) {
  try { window.localStorage.setItem(stageKey(babyId), stage); } catch { /* Saving a record remains available. */ }
}
