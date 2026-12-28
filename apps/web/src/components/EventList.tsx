import { activities, activityFor } from "../features/events/activities";
import { sleepForDay } from "@infant-time/core/sleepForDay";
import { PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { MealToppingChips } from "./MealToppingChips";
import { getMealCombination } from "../features/meals/toppings";
import { BabyEvent } from "@infant-time/shared/types";
import { formatDurationMinutes, formatTime } from "@infant-time/core/time";

interface EventListProps {
  events: BabyEvent[];
  onDelete: (event: BabyEvent) => Promise<void>;
  onEdit: (event: BabyEvent) => void;
}

const DATE_PAGE_SIZE = 7;

const poopAmountLabels = {
  small: "적음",
  normal: "보통",
  large: "많음",
};

const poopColorLabels = {
  ocher: "황토색",
  brown: "갈색",
  dark_brown: "진한 갈색",
  green: "쑥색",
  red_orange: "다홍색",
};

const diaperLabels = {
  wet: "소변",
  dirty: "대변",
  both: "둘다",
};

const temperatureLocationLabels = {
  forehead: "이마",
  ear: "귀",
  armpit: "겨드랑이",
};

function eventDetail(event: BabyEvent): string {
  if (event.eventType === "feed") {
    if ((event.feedingMethod ?? "bottle") === "breast") {
      return `왼쪽 ${event.breastLeftMinutes ?? 0}분 · 오른쪽 ${event.breastRightMinutes ?? 0}분`;
    }

    return `${event.amountMl ?? 0}ml`;
  }

  if (event.eventType === "sleep") {
    if (!event.endedAt) {
      return "진행 중";
    }

    const minutes = Math.max(
      0,
      Math.round(
        (new Date(event.endedAt).getTime() - new Date(event.occurredAt).getTime()) / 60000,
      ),
    );
    return formatDurationMinutes(minutes);
  }

  if (event.eventType === "poop") {
    const amount = event.poopAmount ? poopAmountLabels[event.poopAmount] : "양 미입력";
    const color = event.poopColor ? poopColorLabels[event.poopColor] : "색상 미입력";
    return `${color} · ${amount}`;
  }

  if (event.eventType === "diaper") {
    const diaper = event.diaperType ? diaperLabels[event.diaperType] : "기저귀";
    if (event.diaperType === "wet") {
      return diaper;
    }

    const amount = event.poopAmount ? poopAmountLabels[event.poopAmount] : "양 미입력";
    const color = event.poopColor ? poopColorLabels[event.poopColor] : "색상 미입력";
    return `${diaper} · ${color} · ${amount}`;
  }

  if (event.eventType === "medicine") {
    return `${event.medicineName || "약 종류 미입력"}${event.medicineDose ? ` · ${event.medicineDose}` : ""}`;
  }

  if (event.eventType === "temperature") {
    const location = event.temperatureLocation ? temperatureLocationLabels[event.temperatureLocation] : "위치 미입력";
    return `${event.temperatureC?.toFixed(1) ?? "-"}도 · ${location}`;
  }

  if (event.eventType === "meal") {
    return event.mealAmountG == null ? "양 미입력" : `${event.mealAmountG}g`;
  }

  if (event.eventType === "memo" || event.eventType === "bath" || event.eventType === "pee") return "";

  if (event.eventType === "play") {
    return getPlayDurationLabel(event);
  }

  return "기록";
}

function getPlayDurationLabel(event: BabyEvent): string {
  if (event.eventType !== "play") {
    return "";
  }

  if (!event.endedAt) {
    return "진행 중";
  }

  const minutes = Math.max(
    0,
    Math.round(
      (new Date(event.endedAt).getTime() - new Date(event.occurredAt).getTime()) / 60000,
    ),
  );

  return formatDurationMinutes(minutes);
}

function eventIcon(event: BabyEvent): string {
  if (event.eventType === "pee") return "/icons/pee.svg";
  if (event.eventType === "poop") return "/icons/poo.svg";
  if (event.eventType === "diaper") {
    if (event.diaperType === "wet") {
      return "/icons/pee.svg";
    }

    if (event.diaperType === "dirty") {
      return "/icons/poo.svg";
    }

    return "/icons/diaper.svg";
  }

  return `/icons/${activityFor(event)?.icon ?? "memo"}.svg`;
}

function eventLabel(event: BabyEvent): string {
  if (event.eventType === "feed") {
    return (event.feedingMethod ?? "bottle") === "breast" ? "모유" : "분유";
  }

  if (event.eventType === "meal") {
    const mealName = event.mealName?.trim();
    const generatedCombination = getMealCombination(event.mealToppings ?? []);
    return mealName && mealName !== generatedCombination ? `이유식 (${mealName})` : "이유식";
  }

  if (event.eventType === "pee") return "소변";
  if (event.eventType === "poop") return "대변";
  return activityFor(event)?.label ?? "기록";
}

function eventDateKey(event: BabyEvent): string {
  const occurred = new Date(event.occurredAt);
  const year = occurred.getFullYear();
  const month = `${occurred.getMonth() + 1}`.padStart(2, "0");
  const date = `${occurred.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${date}`;
}

function formatDateHeader(dateKey: string): string {
  const [year, month, date] = dateKey.split("-").map(Number);
  const target = new Date(year, month - 1, date);
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${`${today.getMonth() + 1}`.padStart(2, "0")}-${`${today.getDate()}`.padStart(2, "0")}`;

  const formatted = new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(target);

  return dateKey === todayKey ? `오늘 · ${formatted}` : formatted;
}

function groupEventsByDate(events: BabyEvent[]) {
  const groups = new Map<string, BabyEvent[]>();

  // useEvents and both repositories already return newest-first records.

  events.forEach((event) => {
    const key = eventDateKey(event);
    const group = groups.get(key);
    if (group) group.push(event);
    else groups.set(key, [event]);
  });

  const now = new Date();
  const ongoing = events.filter((event) => event.eventType === "sleep" && !event.endedAt);
  return Array.from(groups.entries()).map(([dateKey, groupEvents]) => {
    const feedTotalMl = groupEvents
      .filter(
        (event) => event.eventType === "feed" && (event.feedingMethod ?? "bottle") === "bottle",
      )
      .reduce((total, event) => total + (event.amountMl ?? 0), 0);
    const breastMinutes = groupEvents
      .filter(
        (event) => event.eventType === "feed" && (event.feedingMethod ?? "bottle") === "breast",
      )
      .reduce(
        (total, event) =>
          total + (event.breastLeftMinutes ?? 0) + (event.breastRightMinutes ?? 0),
        0,
      );
    const dayStart = new Date(`${dateKey}T00:00:00`);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    const { minutes: sleepMinutes } = sleepForDay(
      [...groupEvents, ...ongoing.filter((event) => Date.parse(event.occurredAt) < dayStart.getTime())],
      dayStart, dayEnd, now,
    );

    const mealTotalG = groupEvents
      .filter((event) => event.eventType === "meal")
      .reduce((total, event) => total + (event.mealAmountG ?? 0), 0);
    const totalsLabel = [
      mealTotalG > 0 ? `이유식 ${mealTotalG}g` : null,
      feedTotalMl > 0 ? `분유 ${feedTotalMl}ml` : null,
      breastMinutes > 0 ? `모유 ${breastMinutes}분` : null,
      sleepMinutes > 0 ? `수면 ${formatDurationMinutes(sleepMinutes)}` : null,
    ].filter(Boolean).join(" · ");

    return {
      dateKey,
      totalsLabel,
      events: groupEvents,
      feedTotalMl,
      breastMinutes,
      sleepMinutes,
    };
  });
}

export function EventList({ events, onDelete, onEdit }: EventListProps) {
  const dragStart = useRef<{ id: string; x: number } | null>(null);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [visibleDateCount, setVisibleDateCount] = useState(DATE_PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const [filter, setFilter] = useState("");
  const available = useMemo(() => new Set(events.map(event => activityFor(event)?.icon)), [events]);
  const selected = available.has(filter) ? filter : "";
  const groupedEvents = useMemo(() => groupEventsByDate(
    selected ? events.filter(event => activityFor(event)?.icon === selected) : events,
  ), [events, selected]);
  const visibleGroups = groupedEvents.slice(0, visibleDateCount);
  const hasMoreGroups = visibleDateCount < groupedEvents.length;

  useEffect(() => {
    setVisibleDateCount(DATE_PAGE_SIZE);
    setOpenedId(null);
  }, [events, selected]);

  useEffect(() => {
    if (!hasMoreGroups) {
      return;
    }

    const target = loadMoreRef.current;
    if (!target) {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          return;
        }

        setVisibleDateCount((current) => Math.min(current + DATE_PAGE_SIZE, groupedEvents.length));
      },
      { rootMargin: "240px 0px" },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [groupedEvents.length, hasMoreGroups]);

  function handlePointerDown(event: PointerEvent<HTMLElement>, babyEvent: BabyEvent) {
    dragStart.current = { id: babyEvent.id, x: event.clientX };
  }

  function handlePointerUp(event: PointerEvent<HTMLElement>, babyEvent: BabyEvent) {
    if (!dragStart.current || dragStart.current.id !== babyEvent.id) {
      return;
    }

    const distance = event.clientX - dragStart.current.x;
    dragStart.current = null;

    if (distance > 30) {
      setOpenedId(null);
      return;
    }

    if (distance < -80) {
      setOpenedId(babyEvent.id);
      return;
    }

    if (Math.abs(distance) < 10) {
      if (openedId === babyEvent.id) {
        setOpenedId(null);
        return;
      }

      setOpenedId(null);
      onEdit(babyEvent);
    }
  }

  async function handleDelete(event: BabyEvent) {
    try {
      await onDelete(event);
      setOpenedId(null);
    } catch {
      // App-level feedback explains the failure and the row stays available for retry.
    }
  }

  return (
    <section className="panel recent-panel">
      <div className="section-heading">
        <div>
          <h2>최근 기록</h2>
        </div>
        {available.size > 1 ? (
          <label className={selected ? "record-filter active" : "record-filter"}>
            <span aria-hidden="true">{activities.find(item => item.icon === selected)?.label ?? "전체"}</span>
            <select aria-label="기록 종류 필터" value={selected} onChange={e => setFilter(e.target.value)}>
              <option value="">전체</option>
              {activities.filter(item => available.has(item.icon)).map(item => (
                <option key={item.icon} value={item.icon}>{item.label}</option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      {!events.length ? <p className="empty-copy">아직 기록이 없어요.</p> : null}
      <div className="event-list timeline-list">
        {visibleGroups.map((group) => (
          <section className="event-date-group" key={group.dateKey}>
            <div className="event-date-heading">
              <strong>{formatDateHeader(group.dateKey)}</strong>
              {group.totalsLabel ? <span>{group.totalsLabel}</span> : null}
            </div>
            <div className="event-date-list">
              {group.events.map((event) => (
                <div className="event-swipe" key={event.id}>
                  <button
                    hidden={openedId !== event.id}
                    className="event-delete-button"
                    type="button"
                    onClick={() => void handleDelete(event)}
                  >
                    삭제
                  </button>
                  <article
                    className={`event-row ${event.eventType} ${event.eventType === "meal" ? "event-row-meal" : ""} ${openedId === event.id ? "delete-open" : ""}`}
                    role="button" tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onEdit(event); }
                      if (e.key === "Delete") setOpenedId(event.id);
                      if (e.key === "Escape") setOpenedId(null);
                    }}
                    onPointerCancel={() => { dragStart.current = null; }}
                    onPointerDown={(pointerEvent) => handlePointerDown(pointerEvent, event)}
                    onPointerUp={(pointerEvent) => handlePointerUp(pointerEvent, event)}
                  >
                    <time>{formatTime(event.occurredAt)}</time>
                    <div className={`event-chip ${event.eventType}`}>
                      <img alt="" src={eventIcon(event)} />
                    </div>
                    <div className="event-copy">
                      <strong>{eventLabel(event)}</strong>
                      {event.eventType !== "meal" ? <span>{eventDetail(event)}</span> : null}
                      {event.eventType !== "meal" && event.note?.trim() ? <small>{event.note.trim()}</small> : null}
                    </div>
                    {event.eventType === "meal" ? <strong className="event-meal-amount">{eventDetail(event)}</strong> : null}
                    {event.eventType === "meal" ? (
                      <>
                        <MealToppingChips ids={event.mealToppings ?? []} maxVisible={4} singleLine />
                        {event.note?.trim() ? <small className="event-meal-note">{event.note.trim()}</small> : null}
                      </>
                    ) : null}
                  </article>
                </div>
              ))}
            </div>
          </section>
        ))}
        {hasMoreGroups ? (
          <div className="event-pagination-sentinel" ref={loadMoreRef} aria-hidden="true">
            이전 7일 기록 불러오는 중
          </div>
        ) : null}
      </div>
    </section>
  );
}
