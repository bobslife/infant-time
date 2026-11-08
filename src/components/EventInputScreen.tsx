import { useEffect, useMemo, useRef, useState } from "react";
import { MealToppingChips } from "./MealToppingChips";
import { createCustomToppingId, MAX_TOPPING_NAME_LENGTH, MAX_TOPPINGS, getMealCombination, getRememberedMealStage, getStageToppings, mealStages, mealToppings, rememberMealStage } from "../features/meals/toppings";
import { AdBanner } from "./ads/AdBanner";
import {
  BabyEvent,
  BabyProfile,
  CreateEventInput,
  DiaperType,
  EventType,
  FeedingMethod,
  MealReaction,
  MealStage,
  PoopAmount,
  PoopColor,
  TemperatureLocation,
  UpdateEventInput,
} from "../types";
import { getRecentEventDefaults } from "../features/events/recentEventDefaults";
import { formatDurationMinutes, formatTime, toLocalDateTimeInputValue } from "../lib/time";

interface EventInputScreenProps {
  baby: BabyProfile;
  editingEvent?: BabyEvent | null;
  events: BabyEvent[];
  hideAds?: boolean;
  initialDate?: string | null;
  initialEventType?: EventType;
  initialFeedingMethod?: FeedingMethod;
  onSubmit: (input: CreateEventInput) => Promise<void>;
  onUpdateEvent: (input: UpdateEventInput) => Promise<void>;
}

const feedQuickAmounts = [70, 100, 130, 170, 200, 230];

const diaperOptions: Array<{ value: DiaperType; label: string }> = [
  { value: "wet", label: "소변" },
  { value: "dirty", label: "대변" },
  { value: "both", label: "둘다" },
];

const poopAmounts: Array<{ value: PoopAmount; label: string }> = [
  { value: "small", label: "적음" },
  { value: "normal", label: "보통" },
  { value: "large", label: "많음" },
];

const poopColors: Array<{ value: PoopColor; label: string; className: string }> = [
  { value: "ocher", label: "노랑", className: "ocher" },
  { value: "green", label: "초록", className: "green" },
  { value: "brown", label: "갈색", className: "brown" },
  { value: "dark_brown", label: "진갈", className: "dark-brown" },
  { value: "red_orange", label: "다홍", className: "red-orange" },
];

const temperatureLocations: Array<{ value: TemperatureLocation; label: string }> = [
  { value: "forehead", label: "이마" },
  { value: "ear", label: "귀" },
  { value: "armpit", label: "겨드랑이" },
];

const mealReactions: Array<{ value: MealReaction; label: string }> = [
  { value: "good", label: "잘 먹음" },
  { value: "normal", label: "보통" },
  { value: "poor", label: "적게 먹음" },
  { value: "allergy", label: "반응 있음" },
];

function toInputDateTime(value: string | null | undefined): string {
  return value ? toLocalDateTimeInputValue(new Date(value)) : toLocalDateTimeInputValue();
}

function toInputDate(value: string): string {
  return value.slice(0, 10);
}

function toInputTime(value: string): string {
  return value.slice(11, 16);
}

function combineDateAndTime(date: string, time: string): string {
  return `${date}T${time}`;
}

function addMinutesToInputDateTime(value: string, minutes: number): string {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() + minutes);
  return toLocalDateTimeInputValue(date);
}

function getSleepDuration(startIso: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(startIso).getTime()) / 60000));
  return formatDurationMinutes(minutes);
}

function isEndedBeforeStarted(start: string, end: string): boolean {
  return new Date(end).getTime() < new Date(start).getTime();
}

function normalizeEventType(type: EventType): EventType {
  if (type === "pee" || type === "poop") {
    return "diaper";
  }

  return type;
}

function triggerHaptic() {
  if ("vibrate" in navigator) {
    navigator.vibrate(10);
  }
}

export function EventInputScreen({
  baby,
  editingEvent,
  events,
  hideAds = false,
  initialDate = null,
  initialEventType = "feed",
  initialFeedingMethod = "bottle",
  onSubmit,
  onUpdateEvent,
}: EventInputScreenProps) {
  const [draftEvents] = useState(events);
  const initialOccurredAt = editingEvent ? toInputDateTime(editingEvent.occurredAt) : toLocalDateTimeInputValue();
  const initialEndedAt = editingEvent?.endedAt ? toInputDateTime(editingEvent.endedAt) : "";
  const [eventType, setEventType] = useState<EventType>(normalizeEventType(editingEvent?.eventType ?? initialEventType));
  const [occurredAt, setOccurredAt] = useState(initialOccurredAt);
  const [quickDate, setQuickDate] = useState(toInputDate(initialOccurredAt));
  const [quickTime, setQuickTime] = useState(toInputTime(initialOccurredAt));
  const [endedAt, setEndedAt] = useState(initialEndedAt);
  const [endedDate, setEndedDate] = useState(initialEndedAt ? toInputDate(initialEndedAt) : "");
  const [endedTime, setEndedTime] = useState(initialEndedAt ? toInputTime(initialEndedAt) : "");
  const [amountMl, setAmountMl] = useState(120);
  const feedingMethod: FeedingMethod =
    editingEvent?.eventType === "feed"
      ? editingEvent.feedingMethod ?? "bottle"
      : initialFeedingMethod;
  const [breastLeftMinutes, setBreastLeftMinutes] = useState<number | "">("");
  const [breastRightMinutes, setBreastRightMinutes] = useState<number | "">("");
  const [diaperType, setDiaperType] = useState<DiaperType>("wet");
  const [poopAmount, setPoopAmount] = useState<PoopAmount>("normal");
  const [poopColor, setPoopColor] = useState<PoopColor>("ocher");
  const [medicineName, setMedicineName] = useState("");
  const [medicineDose, setMedicineDose] = useState("");
  const [temperatureC, setTemperatureC] = useState<number | "">("");
  const [temperatureLocation, setTemperatureLocation] = useState<TemperatureLocation>("forehead");
  const [mealName, setMealName] = useState("");
  const [mealStage, setMealStage] = useState<MealStage>(() => editingEvent?.mealStage ?? getRememberedMealStage(baby.id, events));
  const [selectedToppings, setSelectedToppings] = useState<string[]>(editingEvent?.mealToppings ?? []);
  const [showAllToppings, setShowAllToppings] = useState(false);
  const [isToppingCatalogExpanded, setIsToppingCatalogExpanded] = useState(
    () => !(editingEvent?.mealToppings?.length),
  );
  const [isCustomToppingOpen, setIsCustomToppingOpen] = useState(false);
  const [customToppingName, setCustomToppingName] = useState("");
  const [customToppingError, setCustomToppingError] = useState("");
  const customToppingRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (isCustomToppingOpen) customToppingRef.current?.focus();
  }, [isCustomToppingOpen]);
  function addCustomTopping() {
    try {
      const id = createCustomToppingId(customToppingName);
      if (selectedToppings.includes(id)) {
        setCustomToppingError("이미 선택한 재료예요");
        return;
      }
      if (selectedToppings.length >= MAX_TOPPINGS) {
        setCustomToppingError(`토핑은 최대 ${MAX_TOPPINGS}개까지 선택할 수 있어요`);
        return;
      }
      setSelectedToppings((current) => [...current, id]);
      setCustomToppingName("");
      setCustomToppingError("");
      setIsCustomToppingOpen(false);
    } catch (error) {
      setCustomToppingError(error instanceof Error ? error.message : "재료 이름을 확인해 주세요");
    }
  }
  const visibleToppings = showAllToppings ? mealToppings : getStageToppings(mealStage);
  function toggleTopping(id: string) {
    if (!selectedToppings.includes(id) && selectedToppings.length >= MAX_TOPPINGS) {
      setCustomToppingError(`토핑은 최대 ${MAX_TOPPINGS}개까지 선택할 수 있어요`);
      return;
    }
    setCustomToppingError("");
    setSelectedToppings((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  const [mealAmountG, setMealAmountG] = useState<number | "">("");
  const [mealReaction, setMealReaction] = useState<MealReaction>("good");
  const [memoText, setMemoText] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [now, setNow] = useState(new Date());
  const submitLockRef = useRef(false);

  const ongoingSleep = useMemo(
    () => events.find((event) => event.eventType === "sleep" && !event.endedAt) ?? null,
    [events],
  );
  const activeOngoingSleep = initialDate
    ? null
    : draftEvents.find((event) => event.eventType === "sleep" && !event.endedAt) ?? null;
  const recentDefaults = useMemo(() => getRecentEventDefaults(draftEvents), [draftEvents]);
  const latestSleepEventId = useMemo(
    () => events.find((event) => event.eventType === "sleep")?.id ?? null,
    [events],
  );
  const feedEvents = useMemo(
    () =>
      events
        .filter(
          (event) => event.eventType === "feed" && (event.feedingMethod ?? "bottle") === "bottle",
        )
        .slice(0, 5),
    [events],
  );
  const recentFeedAverage = feedEvents.length
    ? Math.round(feedEvents.reduce((total, event) => total + (event.amountMl ?? 0), 0) / feedEvents.length)
    : null;
  const previousFeedAmount = feedEvents[0]?.amountMl ?? null;
  const feedDiff = previousFeedAmount === null ? null : amountMl - previousFeedAmount;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toastMessage) {
      return;
    }

    const timer = window.setTimeout(() => setToastMessage(null), 1800);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (!editingEvent) {
      const currentTime = toLocalDateTimeInputValue();
      const current = initialDate ? `${initialDate}${currentTime.slice(10)}` : currentTime;
      const normalizedInitialType = normalizeEventType(initialEventType);
      const todayKey = currentTime.slice(0, 10);
      const isPastDate = Boolean(initialDate && initialDate < todayKey);
      const defaultSleepStart = activeOngoingSleep ? toInputDateTime(activeOngoingSleep.occurredAt) : current;
      const defaultSleepEnd =
        normalizedInitialType === "sleep"
          ? activeOngoingSleep
            ? current
            : isPastDate
              ? addMinutesToInputDateTime(defaultSleepStart, 90)
              : ""
          : "";
      const defaultPlayEnd =
        normalizedInitialType === "play" && isPastDate
          ? addMinutesToInputDateTime(current, 30)
          : "";
      setEventType(normalizedInitialType);
      setOccurredAt(current);
      setQuickDate(toInputDate(current));
      setQuickTime(toInputTime(current));
      if (normalizedInitialType === "sleep") {
        setOccurredAt(defaultSleepStart);
        setQuickDate(toInputDate(defaultSleepStart));
        setQuickTime(toInputTime(defaultSleepStart));
        setEndedAtFromDateTime(defaultSleepEnd);
      } else {
        setEndedAtFromDateTime("");
      }
      setAmountMl(recentDefaults.bottleAmountMl);
      setBreastLeftMinutes("");
      setBreastRightMinutes("");
      setDiaperType(recentDefaults.diaperType);
      setPoopAmount(recentDefaults.poopAmount);
      setPoopColor(recentDefaults.poopColor);
      setMedicineName(recentDefaults.medicineName);
      setMedicineDose(recentDefaults.medicineDose);
      setTemperatureC("");
      setTemperatureLocation(recentDefaults.temperatureLocation);
      setMealName("");
      setMealStage(getRememberedMealStage(baby.id, draftEvents));
      setSelectedToppings([]);
      setShowAllToppings(false);
      setIsToppingCatalogExpanded(true);
      setIsCustomToppingOpen(false);
      setCustomToppingName("");
      setCustomToppingError("");
      setMealAmountG(recentDefaults.mealAmountG);
      setMealReaction(recentDefaults.mealReaction);
      setMemoText("");
      if (normalizedInitialType === "play") {
        setEndedAtFromDateTime(defaultPlayEnd);
      }
      return;
    }

    const normalizedType = normalizeEventType(editingEvent.eventType);
    setEventType(normalizedType);
    const nextOccurredAt = toInputDateTime(editingEvent.occurredAt);
    setOccurredAt(nextOccurredAt);
    setQuickDate(toInputDate(nextOccurredAt));
    setQuickTime(toInputTime(nextOccurredAt));
    const nextEndedAt = editingEvent.endedAt ? toInputDateTime(editingEvent.endedAt) : "";
    setEndedAt(nextEndedAt);
    setEndedDate(nextEndedAt ? toInputDate(nextEndedAt) : "");
    setEndedTime(nextEndedAt ? toInputTime(nextEndedAt) : "");
    setAmountMl(editingEvent.amountMl ?? 120);
    setBreastLeftMinutes(editingEvent.breastLeftMinutes ?? "");
    setBreastRightMinutes(editingEvent.breastRightMinutes ?? "");
    setDiaperType(editingEvent.diaperType ?? (editingEvent.eventType === "poop" ? "dirty" : "wet"));
    setPoopAmount(editingEvent.poopAmount ?? "normal");
    setPoopColor(editingEvent.poopColor ?? "ocher");
    setMedicineName(editingEvent.medicineName ?? "");
    setMedicineDose(editingEvent.medicineDose ?? "");
    setTemperatureC(editingEvent.temperatureC ?? "");
    setTemperatureLocation(editingEvent.temperatureLocation ?? "forehead");
    setMealName(editingEvent.mealToppings?.length && editingEvent.mealName === getMealCombination(editingEvent.mealToppings) ? "" : editingEvent.mealName ?? "");
    setMealStage(editingEvent.mealStage ?? getRememberedMealStage(baby.id, draftEvents));
    setSelectedToppings(editingEvent.mealToppings ?? []);
    setShowAllToppings(false);
    setIsToppingCatalogExpanded(!(editingEvent.mealToppings?.length));
    setIsCustomToppingOpen(false);
    setCustomToppingName("");
    setCustomToppingError("");
    setMealAmountG(editingEvent.mealAmountG ?? "");
    setMealReaction(editingEvent.mealReaction ?? "good");
    setMemoText(editingEvent.note ?? "");
  }, [baby.id, activeOngoingSleep, draftEvents, editingEvent, initialDate, initialEventType, initialFeedingMethod, recentDefaults]);

  function showSavedToast(message: string) {
    setToastMessage(message);
  }

  function handleQuickDateChange(value: string) {
    setQuickDate(value);
    setOccurredAt(combineDateAndTime(value, quickTime));
  }

  function handleQuickTimeChange(value: string) {
    setQuickTime(value);
    setOccurredAt(combineDateAndTime(quickDate, value));
  }

  function handleEndedDateChange(value: string) {
    setEndedDate(value);
    setEndedAt(value && endedTime ? combineDateAndTime(value, endedTime) : "");
  }

  function handleEndedTimeChange(value: string) {
    const nextDate = endedDate || quickDate;
    setEndedDate(nextDate);
    setEndedTime(value);
    setEndedAt(nextDate && value ? combineDateAndTime(nextDate, value) : "");
  }

  function setEndedAtFromDateTime(value: string) {
    setEndedAt(value);
    setEndedDate(value ? toInputDate(value) : "");
    setEndedTime(value ? toInputTime(value) : "");
  }

  function buildCurrentInput(): CreateEventInput {
    const hasPoopDetail = eventType === "diaper" && diaperType !== "wet";

    return {
      babyId: baby.id,
      eventType,
      occurredAt,
      endedAt: (eventType === "sleep" || eventType === "play") && endedAt ? endedAt : null,
      amountMl: eventType === "feed" && feedingMethod === "bottle" ? amountMl : null,
      feedingMethod: eventType === "feed" ? feedingMethod : null,
      breastLeftMinutes:
        eventType === "feed" && feedingMethod === "breast" && breastLeftMinutes !== ""
          ? breastLeftMinutes
          : null,
      breastRightMinutes:
        eventType === "feed" && feedingMethod === "breast" && breastRightMinutes !== ""
          ? breastRightMinutes
          : null,
      diaperType: eventType === "diaper" ? diaperType : null,
      poopAmount: hasPoopDetail ? poopAmount : null,
      poopColor: hasPoopDetail ? poopColor : null,
      medicineName: eventType === "medicine" ? medicineName.trim() : null,
      medicineDose: eventType === "medicine" ? medicineDose.trim() || null : null,
      medicineNextAt: null,
      temperatureC: eventType === "temperature" && temperatureC !== "" ? temperatureC : null,
      temperatureLocation: eventType === "temperature" ? temperatureLocation : null,
      mealStage: eventType === "meal" ? mealStage : null,
      mealToppings: eventType === "meal" ? selectedToppings : [],
      mealName: eventType === "meal" ? mealName.trim() || null : null,
      mealAmountG: eventType === "meal" && mealAmountG !== "" ? mealAmountG : null,
      mealReaction: eventType === "meal" ? mealReaction : null,
      note: memoText.trim() || undefined,
    };
  }

  function validateInput(input: CreateEventInput): string | null {
    if (input.eventType === "meal" && customToppingName.trim()) {
      return "직접 입력한 재료의 추가 버튼을 눌러 조합에 넣어주세요";
    }
    if (input.eventType === "meal" && input.mealAmountG != null &&
      (!Number.isInteger(input.mealAmountG) || input.mealAmountG < 0 || input.mealAmountG > 500)) {
      return "이유식 양은 0~500g 사이의 정수로 입력해 주세요";
    }
    if (input.eventType === "feed" && input.feedingMethod === "breast") {
      const leftMinutes = input.breastLeftMinutes ?? 0;
      const rightMinutes = input.breastRightMinutes ?? 0;

      if (
        leftMinutes < 0 ||
        leftMinutes > 120 ||
        rightMinutes < 0 ||
        rightMinutes > 120
      ) {
        return "모유 수유 시간은 좌우 각각 0~120분으로 입력해 주세요";
      }

      if (leftMinutes + rightMinutes < 1) {
        return "왼쪽 또는 오른쪽 수유 시간을 1분 이상 입력해 주세요";
      }
    }

    if (
      input.eventType === "temperature" &&
      input.temperatureC !== null &&
      input.temperatureC !== undefined &&
      (input.temperatureC < 34 || input.temperatureC > 43)
    ) {
      return "체온을 34~43도 사이로 입력해 주세요";
    }

    if (input.eventType === "sleep" && input.endedAt && isEndedBeforeStarted(input.occurredAt, input.endedAt)) {
      return "종료 시간이 시작 시간보다 빨라요";
    }

    if (input.eventType === "play" && input.endedAt && isEndedBeforeStarted(input.occurredAt, input.endedAt)) {
      return "종료 시간이 시작 시간보다 빨라요";
    }

    return null;
  }

  async function submitQuick(input: CreateEventInput, message: string) {
    if (submitLockRef.current) {
      return;
    }

    const errorMessage = validateInput(input);
    if (errorMessage) {
      showSavedToast(errorMessage);
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);

    try {
      if (editingEvent) {
        await onUpdateEvent({ ...input, id: editingEvent.id });
      } else {
        await onSubmit(input);
      }
      if (input.eventType === "meal" && input.mealStage && !editingEvent) {
        rememberMealStage(baby.id, input.mealStage);
      }
      triggerHaptic();
      const current = toLocalDateTimeInputValue();
      setOccurredAt(current);
      setQuickDate(toInputDate(current));
      setQuickTime(toInputTime(current));
      setEndedAtFromDateTime("");
      setMemoText("");
      showSavedToast(message);
    } catch (error) {
      showSavedToast(error instanceof Error ? error.message : "기록을 저장하지 못했어요. 입력값은 그대로 유지했어요.");
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function updateExistingEvent(input: CreateEventInput, eventId: string, message: string) {
    if (submitLockRef.current) {
      return;
    }

    const errorMessage = validateInput(input);
    if (errorMessage) {
      showSavedToast(errorMessage);
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);

    try {
      await onUpdateEvent({ ...input, id: eventId });
      triggerHaptic();
      const current = toLocalDateTimeInputValue();
      setOccurredAt(current);
      setQuickDate(toInputDate(current));
      setQuickTime(toInputTime(current));
      setEndedAtFromDateTime("");
      setMemoText("");
      showSavedToast(message);
    } catch (error) {
      showSavedToast(error instanceof Error ? error.message : "기록을 수정하지 못했어요. 입력값은 그대로 유지했어요.");
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleQuickFeed() {
    const breastTotal =
      (breastLeftMinutes === "" ? 0 : breastLeftMinutes) +
      (breastRightMinutes === "" ? 0 : breastRightMinutes);
    const message =
      feedingMethod === "breast"
        ? `모유 수유 ${breastTotal}분 저장`
        : `분유 ${amountMl}ml 저장`;
    await submitQuick(
      buildCurrentInput(),
      editingEvent ? (feedingMethod === "breast" ? "모유 기록 수정" : "분유 기록 수정") : message,
    );
  }

  async function handleSleepSave() {
    const input = buildCurrentInput();

    if (editingEvent) {
      if (editingEvent.eventType === "sleep" && !endedAt) {
        const current = toLocalDateTimeInputValue();
        setEndedAtFromDateTime(current);
        await submitQuick({ ...input, endedAt: current }, "수면 종료 저장");
        return;
      }

      await submitQuick(input, endedAt ? "수면 수정 저장" : "수면 종료 저장");
      return;
    }

    if (!initialDate && activeOngoingSleep?.id !== ongoingSleep?.id) {
      showSavedToast("수면 상태가 바뀌었어요. 기록 화면을 다시 열어 확인해 주세요.");
      return;
    }

    if (activeOngoingSleep) {
      const current = toLocalDateTimeInputValue();
      const sleepEnd = endedAt || current;
      setEndedAtFromDateTime(sleepEnd);
      await updateExistingEvent(
        {
          ...input,
          eventType: "sleep",
          occurredAt: toInputDateTime(activeOngoingSleep.occurredAt),
          endedAt: sleepEnd,
          note: memoText.trim() || activeOngoingSleep.note,
        },
        activeOngoingSleep.id,
        "수면 종료 저장",
      );
      return;
    }

    await submitQuick(input, "수면 시작 저장");
  }

  const sleepStatusStart = editingEvent?.eventType === "sleep" ? occurredAt : activeOngoingSleep?.occurredAt ?? occurredAt;
  const isEditingSleep = editingEvent?.eventType === "sleep";
  const isHistoricalNewEvent = Boolean(
    !editingEvent &&
    initialDate &&
    initialDate < toLocalDateTimeInputValue(now).slice(0, 10),
  );
  const isEditingLatestSleep =
    isEditingSleep && latestSleepEventId !== null && editingEvent.id === latestSleepEventId;
  const sleepStatusTitle =
    eventType === "sleep" && activeOngoingSleep && !editingEvent
      ? `${getSleepDuration(activeOngoingSleep.occurredAt, now)}째 수면 중`
      : eventType === "sleep" && isHistoricalNewEvent
        ? "수면 기록"
      : isEditingSleep
        ? endedAt
          ? "수면 기록"
          : `${getSleepDuration(occurredAt, now)}째 수면 중`
        : "깨어 있음";
  const sleepStatusDescription =
    eventType === "sleep" && activeOngoingSleep && !editingEvent
      ? `${formatTime(sleepStatusStart)} 시작 · 예상 기상 ${formatTime(new Date(new Date(sleepStatusStart).getTime() + 90 * 60000).toISOString())}`
      : eventType === "sleep" && isHistoricalNewEvent
        ? "과거 기록은 시작과 종료 시간을 함께 확인해 주세요."
      : isEditingSleep
        ? endedAt
          ? `${formatTime(occurredAt)} 시작 · ${formatTime(endedAt)} 종료`
          : `${formatTime(occurredAt)} 시작`
        : "재우기 시작하면 시간이 자동 기록돼요.";
  const saveButtonLabel = isSubmitting
    ? "저장 중..."
    : editingEvent
      ? "수정하기"
      : eventType === "memo"
        ? "메모 저장"
        : eventType === "play"
          ? "놀이 저장"
        : "바로 기록하기";
  const sleepSaveButtonLabel = isSubmitting
    ? "저장 중..."
    : isEditingSleep && !isEditingLatestSleep
      ? "수면 기록 수정"
      : activeOngoingSleep || (isEditingSleep && !endedAt)
        ? "수면 종료"
        : isHistoricalNewEvent
          ? "수면 기록하기"
        : isEditingSleep
          ? "수면 기록 수정"
          : "수면 시작";

  return (
    <section className="screen-stack action-screen">
      <section
        className={`panel quick-action-card ${eventType}${
          eventType === "feed" ? ` feed-${feedingMethod}` : ""
        }`}
      >
        <div className="quick-action-scroll">
          <div className={eventType === "sleep" ? "sleep-status-card" : "quick-status"}>
            {eventType === "feed" ? (
              <>
                <strong>
                  {feedingMethod === "breast"
                    ? `모유 ${
                        (breastLeftMinutes === "" ? 0 : breastLeftMinutes) +
                        (breastRightMinutes === "" ? 0 : breastRightMinutes)
                      }분`
                    : `${amountMl}ml`}
                </strong>
                {feedingMethod === "breast" ? (
                  <small>
                    왼쪽 {breastLeftMinutes === "" ? 0 : breastLeftMinutes}분 · 오른쪽{" "}
                    {breastRightMinutes === "" ? 0 : breastRightMinutes}분
                  </small>
                ) : (
                  <small>
                    {recentFeedAverage ? `최근 분유 평균 ${recentFeedAverage}ml` : "빠른 버튼으로 분유량을 선택해요"}
                    {feedDiff !== null ? ` · 이전보다 ${Math.abs(feedDiff)}ml ${feedDiff >= 0 ? "많아요" : "적어요"}` : ""}
                  </small>
                )}
              </>
            ) : null}
            {eventType === "sleep" ? (
              <>
                <strong>{sleepStatusTitle}</strong>
                <small>{sleepStatusDescription}</small>
              </>
            ) : null}
            {eventType === "diaper" ? (
              <>
                <strong>{diaperOptions.find((item) => item.value === diaperType)?.label}</strong>
                <small>
                  {!editingEvent && recentDefaults.hasDiaper
                    ? "최근 입력값을 불러왔어요. 달라진 부분만 바꿔주세요."
                    : "기저귀 상태를 한 번에 기록해요."}
                </small>
              </>
            ) : null}
            {eventType === "medicine" ? (
              <>
                <strong>약 복용</strong>
                <small>
                  {!editingEvent && recentDefaults.hasMedicine
                    ? "최근 약 이름과 용량을 불러왔어요."
                    : "약 이름, 용량, 복용 시간을 기록할 수 있어요."}
                </small>
              </>
            ) : null}
            {eventType === "temperature" ? (
              <>
                <strong>{temperatureC === "" ? "체온" : `${temperatureC.toFixed(1)}도`}</strong>
                <small>
                  {temperatureC === ""
                    ? !editingEvent && recentDefaults.hasTemperatureLocation
                      ? "최근 측정 위치를 불러왔어요. 체온 값은 새로 입력해 주세요."
                      : "시간만 기록해도 저장돼요."
                    : temperatureC >= 38
                      ? "고열 경향"
                      : temperatureC >= 37.5
                        ? "미열 경향"
                        : "정상 범위 경향"}
                </small>
              </>
            ) : null}
            {eventType === "meal" ? (
              <>
                <strong>{mealAmountG === "" ? "이유식" : `${mealAmountG}g`}</strong>
                <small>
                  {!editingEvent && recentDefaults.hasMeal
                    ? "최근 이유식 양과 반응을 불러왔어요. 토핑은 새로 선택해 주세요."
                    : "먹은 양과 토핑 조합, 반응을 함께 남겨요."}
                </small>
              </>
            ) : null}
            {eventType === "memo" ? (
              <>
                <strong>메모</strong>
                <small>홈에서 남긴 메모를 수정할 수 있어요.</small>
              </>
            ) : null}
            {eventType === "bath" ? (
              <>
                <strong>목욕</strong>
                <small>목욕한 날짜와 시간을 기록해요.</small>
              </>
            ) : null}
            {eventType === "play" ? (
              <>
                <strong>놀이</strong>
                <small>시간만 기록하거나 내용을 함께 남겨요.</small>
              </>
            ) : null}
          </div>

        {eventType === "feed" ? (
          <>
            {feedingMethod === "bottle" ? (
              <>
                <div className="quick-chip-row" aria-label="빠른 분유량">
                  {feedQuickAmounts.map((amount) => (
                    <button className={amountMl === amount ? "active" : ""} key={amount} type="button" onClick={() => setAmountMl(amount)}>
                      {amount}
                    </button>
                  ))}
                </div>
                <div className="amount-stepper" aria-label="분유량">
                  <button type="button" onClick={() => setAmountMl((current) => Math.max(0, current - 10))}>-10</button>
                  <strong>{amountMl}ml</strong>
                  <button type="button" onClick={() => setAmountMl((current) => Math.min(300, current + 10))}>+10</button>
                </div>
              </>
            ) : (
              <div className="breast-duration-grid">
                <label>
                  <span>왼쪽</span>
                  <input
                    inputMode="numeric"
                    max="120"
                    min="0"
                    type="number"
                    value={breastLeftMinutes}
                    onChange={(event) =>
                      setBreastLeftMinutes(
                        event.target.value === "" ? "" : Math.min(120, Math.max(0, Number(event.target.value))),
                      )
                    }
                  />
                  <small>분</small>
                </label>
                <label>
                  <span>오른쪽</span>
                  <input
                    inputMode="numeric"
                    max="120"
                    min="0"
                    type="number"
                    value={breastRightMinutes}
                    onChange={(event) =>
                      setBreastRightMinutes(
                        event.target.value === "" ? "" : Math.min(120, Math.max(0, Number(event.target.value))),
                      )
                    }
                  />
                  <small>분</small>
                </label>
              </div>
            )}
          </>
        ) : null}

        {eventType === "medicine" ? (
          <div className="stacked-fields">
            <label className="medicine-name-field">
              <span>약 이름</span>
              <input value={medicineName} onChange={(event) => setMedicineName(event.target.value)} placeholder="예: 비타민 D" />
            </label>
            <label className="medicine-name-field">
              <span>용량</span>
              <input value={medicineDose} onChange={(event) => setMedicineDose(event.target.value)} placeholder="예: 1방울, 2.5ml" />
            </label>
          </div>
        ) : null}

        {eventType === "temperature" ? (
          <div className="stacked-fields">
            <label className="medicine-name-field">
              <span>체온</span>
              <input
                type="number"
                step="0.1"
                min="34"
                max="43"
                value={temperatureC}
                onChange={(event) => setTemperatureC(event.target.value === "" ? "" : Number(event.target.value))}
              />
            </label>
            <div className="choice-grid">
              {temperatureLocations.map((option) => (
                <button className={temperatureLocation === option.value ? "active" : ""} key={option.value} type="button" onClick={() => setTemperatureLocation(option.value)}>
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {eventType === "diaper" || eventType === "meal" || eventType === "bath" || eventType === "medicine" || eventType === "temperature" || eventType === "feed" ? (
          <div className="quick-time-card" aria-label="기록 시간">
            <label>
              <span>날짜</span>
              <input type="date" value={quickDate} onChange={(event) => handleQuickDateChange(event.target.value)} />
            </label>
            <label>
              <span>시간</span>
              <input type="time" value={quickTime} onChange={(event) => handleQuickTimeChange(event.target.value)} />
            </label>
          </div>
        ) : null}

        {eventType === "sleep" || eventType === "play" ? (
          <div className="sleep-time-editor" aria-label={eventType === "play" ? "놀이 시간 입력" : "수면 시간 입력"}>
            <label>
              <span>시작 날짜</span>
              <input type="date" value={quickDate} onChange={(event) => handleQuickDateChange(event.target.value)} />
            </label>
            <label>
              <span>시작 시간</span>
              <input type="time" value={quickTime} onChange={(event) => handleQuickTimeChange(event.target.value)} />
            </label>
            <label>
              <span>종료 날짜</span>
              <input type="date" value={endedDate} onChange={(event) => handleEndedDateChange(event.target.value)} />
            </label>
            <label>
              <span>종료 시간</span>
              <input type="time" value={endedTime} onChange={(event) => handleEndedTimeChange(event.target.value)} />
            </label>
          </div>
        ) : null}

        {eventType === "diaper" ? (
          <div className="quick-poop-row">
            <div className="choice-grid">
              {diaperOptions.map((option) => (
                <button className={diaperType === option.value ? "active" : ""} key={option.value} type="button" onClick={() => setDiaperType(option.value)}>
                  {option.label}
                </button>
              ))}
            </div>
            {diaperType !== "wet" ? (
              <>
                <div className="choice-grid">
                  {poopAmounts.map((option) => (
                    <button className={poopAmount === option.value ? "active" : ""} key={option.value} type="button" onClick={() => setPoopAmount(option.value)}>
                      {option.label}
                    </button>
                  ))}
                </div>
                <div className="color-grid">
                  {poopColors.map((option) => (
                    <button className={poopColor === option.value ? "active" : ""} aria-label={option.label} key={option.value} type="button" onClick={() => setPoopColor(option.value)}>
                      <i className={option.className} />
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        ) : null}

        {eventType === "meal" ? (
          <div className="stacked-fields">
            <section className="meal-topping-picker" aria-label="이유식 토핑 선택">
              <div className="meal-picker-heading"><strong>어떤 토핑을 먹었나요?</strong><span>여러 개 선택</span></div>
              <div className="meal-stage-tabs" aria-label="이유식 단계">
                {mealStages.map((stage) => (
                  <button key={stage.value} type="button" aria-pressed={mealStage === stage.value} className={mealStage === stage.value ? "active" : ""}
                    onClick={() => { setMealStage(stage.value); if (!editingEvent) rememberMealStage(baby.id, stage.value); }}>
                    {stage.label}
                  </button>
                ))}
              </div>
              <p className="meal-picker-help">우리 아기의 단계로 선택하세요. 단계별 목록 외 재료도 전체 재료에서 고를 수 있어요.</p>
              <button
                type="button"
                className="meal-catalog-toggle meal-catalog-disclosure"
                aria-expanded={isToppingCatalogExpanded}
                aria-controls="meal-topping-catalog"
                onClick={() => setIsToppingCatalogExpanded((value) => !value)}
              >
                {isToppingCatalogExpanded
                  ? "재료 선택 접기"
                  : `재료 선택하기${selectedToppings.length ? ` · ${selectedToppings.length}개 선택` : ""}`}
              </button>
              <div id="meal-topping-catalog" hidden={!isToppingCatalogExpanded}>
                {isToppingCatalogExpanded ? (
                  <div className="meal-topping-catalog-content">
                    <button type="button" className="meal-catalog-toggle" aria-pressed={showAllToppings} onClick={() => setShowAllToppings((value) => !value)}>
                      {showAllToppings ? "단계별 재료 보기" : "전체 재료 보기"}
                    </button>
                    <div className="meal-topping-grid">
                      {visibleToppings.map((item) => (
                        <button type="button" key={item.id} className={selectedToppings.includes(item.id) ? "selected" : ""}
                          aria-pressed={selectedToppings.includes(item.id)} onClick={() => toggleTopping(item.id)}>
                          <img src={`/icons/toppings/${item.id}.svg`} alt="" />
                          <span>{item.label}</span>
                          {selectedToppings.includes(item.id) ? <span className="topping-check" aria-hidden="true">✓</span> : null}
                        </button>
                      ))}
                      <button type="button" className="meal-custom-add" aria-expanded={isCustomToppingOpen} aria-controls="custom-topping-editor"
                        onClick={() => setIsCustomToppingOpen(true)}>
                        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                        <span>직접 추가</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
              <div id="custom-topping-editor" hidden={!isCustomToppingOpen || !isToppingCatalogExpanded}>
                {isCustomToppingOpen && isToppingCatalogExpanded ? (
                  <div className="meal-custom-editor">
                    <label htmlFor="custom-topping-name">재료 이름</label>
                    <div className="meal-custom-input-row">
                      <input id="custom-topping-name" ref={customToppingRef} value={customToppingName} maxLength={MAX_TOPPING_NAME_LENGTH}
                        placeholder="예: 비트, 연근" aria-describedby={customToppingError ? "custom-topping-error" : undefined}
                        onChange={(event) => { setCustomToppingName(event.target.value); setCustomToppingError(""); }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); addCustomTopping(); }
                        }} />
                      <button type="button" onClick={addCustomTopping}>추가</button>
                      <button type="button" className="meal-custom-cancel" onClick={() => { setIsCustomToppingOpen(false); setCustomToppingName(""); setCustomToppingError(""); }}>취소</button>
                    </div>
                    <small>재료를 하나씩 추가해주세요. 아이콘 대신 이름으로 표시돼요.</small>
                  </div>
                ) : null}
              </div>
              {customToppingError ? <p id="custom-topping-error" className="meal-custom-error" role="alert">{customToppingError}</p> : null}
              <div className="meal-selection-summary">
                <strong>선택한 조합 · {selectedToppings.length}개</strong>
                {selectedToppings.length ? <MealToppingChips ids={selectedToppings} onRemove={toggleTopping} /> : <p>오늘 먹은 재료를 눌러 조합해주세요.</p>}
              </div>
            </section>
            <label className="medicine-name-field">
              <span>이유식 이름 (선택)</span>
              <input value={mealName} onChange={(event) => setMealName(event.target.value)} placeholder="예: 소고기 채소죽" />
            </label>
            <label className="medicine-name-field">
              <span>양(g)</span>
              <input
                type="number"
                min="0"
                max="500"
                value={mealAmountG}
                onChange={(event) => setMealAmountG(event.target.value === "" ? "" : Number(event.target.value))}
              />
            </label>
            <div className="choice-grid">
              {mealReactions.map((option) => (
                <button className={mealReaction === option.value ? "active" : ""} key={option.value} type="button" onClick={() => setMealReaction(option.value)}>
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {eventType === "play" ? (
          <div className="stacked-fields">
            <label className="medicine-name-field">
              <span>무엇을 하고 놀았나요?</span>
              <textarea
                rows={3}
                value={memoText}
                onChange={(event) => setMemoText(event.target.value)}
                placeholder="예: 터미타임, 모빌 보기, 책 읽기"
              />
            </label>
          </div>
        ) : null}

        {eventType === "memo" ? (
          <div className="stacked-fields">
            <label className="medicine-name-field">
              <span>메모</span>
              <textarea
                rows={4}
                value={memoText}
                onChange={(event) => setMemoText(event.target.value)}
                placeholder="메모를 입력해 주세요"
              />
            </label>
          </div>
        ) : null}

        {eventType !== "memo" && eventType !== "play" ? (
          <div className="stacked-fields">
            <label className="medicine-name-field">
              <span>메모</span>
              <textarea
                rows={2}
                value={memoText}
                onChange={(event) => setMemoText(event.target.value)}
                placeholder="필요하면 짧게 남겨요"
              />
            </label>
          </div>
        ) : null}
        </div>

        <div className="quick-button-row">
          {eventType === "feed" ? (
            <button className="primary-button quick-save-button" disabled={isSubmitting} type="button" onClick={() => void handleQuickFeed()}>
              {isSubmitting
                ? "저장 중..."
                : editingEvent
                  ? feedingMethod === "breast"
                    ? "모유 기록 수정"
                    : "분유 기록 수정"
                  : feedingMethod === "breast"
                    ? "모유 기록하기"
                    : "분유 기록하기"}
            </button>
          ) : null}
          {eventType === "sleep" ? (
            <button className="primary-button quick-save-button" disabled={isSubmitting} type="button" onClick={() => void handleSleepSave()}>
              {sleepSaveButtonLabel}
            </button>
          ) : null}
          {eventType !== "feed" && eventType !== "sleep" ? (
            <button className="primary-button quick-save-button" disabled={isSubmitting} type="button" onClick={() => void submitQuick(buildCurrentInput(), editingEvent ? "수정했어요" : "저장했어요")}>
              {saveButtonLabel}
            </button>
          ) : null}
        </div>

      </section>

      {toastMessage ? <div className="toast-message">{toastMessage}</div> : null}
      {!hideAds ? <AdBanner placement="activity-bottom" /> : null}
    </section>
  );
}
