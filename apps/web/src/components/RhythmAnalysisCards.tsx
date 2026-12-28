import { activities, activityFor } from "../features/events/activities";
import { formatDurationMinutes as formatDuration } from "@infant-time/core/time";
import { sleepForDay } from "@infant-time/core/sleepForDay";
import { useEffect, useMemo, useState } from "react";
import type { BabyEvent } from "@infant-time/shared/types";

type RhythmMetric = "interval" | "total";
type RhythmSeriesKey = "bottle" | "breast" | "meal" | "sleep";

interface RhythmDay {
  dateKey: string;
  label: string;
  fullLabel: string;
  start: number;
  end: number;
}

interface RhythmDatum {
  dateKey: string;
  label: string;
  total: number;
  interval: number | null;
  hasRecords: boolean;
}

interface RhythmSeries {
  key: RhythmSeriesKey;
  label: string;
  icon: string;
  tone: "feed" | "breast" | "meal" | "sleep";
  data: RhythmDatum[];
}

interface RhythmAnalysisCardsProps {
  events: BabyEvent[];
}

const seriesMeta: Array<Omit<RhythmSeries, "data">> = [
  { key: "bottle", label: "분유", icon: "/icons/feeding.svg", tone: "feed" },
  { key: "breast", label: "모유", icon: "/icons/breastfeed.svg", tone: "breast" },
  { key: "meal", label: "이유식", icon: "/icons/babyfood.svg", tone: "meal" },
  { key: "sleep", label: "수면", icon: "/icons/sleeping.svg", tone: "sleep" },
];

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function buildRecentDays(now: Date): RhythmDay[] {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - index));
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    const isToday = index === 6;
    return {
      dateKey: toDateKey(date),
      label: isToday ? "오늘" : `${date.getMonth() + 1}/${date.getDate()}`,
      fullLabel: `${date.getMonth() + 1}월 ${date.getDate()}일${isToday ? " · 오늘" : ""}`,
      start: date.getTime(),
      end: next.getTime(),
    };
  });
}

function getAverageInterval(events: BabyEvent[], key: RhythmSeriesKey): number | null {
  const sorted = [...events].sort((left, right) => new Date(left.occurredAt).getTime() - new Date(right.occurredAt).getTime());
  const intervals: number[] = [];

  for (let index = 1; index < sorted.length; index += 1) {
    const current = new Date(sorted[index].occurredAt).getTime();
    const previous = key === "sleep" && sorted[index - 1].endedAt
      ? new Date(sorted[index - 1].endedAt!).getTime()
      : new Date(sorted[index - 1].occurredAt).getTime();
    if (current > previous) intervals.push(Math.round((current - previous) / 60000));
  }

  if (!intervals.length) return null;
  return Math.round(intervals.reduce((sum, value) => sum + value, 0) / intervals.length);
}

function getTotal(events: BabyEvent[], key: RhythmSeriesKey, now: Date, day: RhythmDay) {
  if (key === "bottle") return events.reduce((sum, event) => sum + (event.amountMl ?? 0), 0);
  if (key === "breast") return events.reduce((sum, event) => sum + (event.breastLeftMinutes ?? 0) + (event.breastRightMinutes ?? 0), 0);
  if (key === "meal") return events.reduce((sum, event) => sum + (event.mealAmountG ?? 0), 0);
  return sleepForDay(events, new Date(day.start), new Date(day.end), now).minutes;
}

function formatCompactDuration(value: number) {
  if (value < 60) return `${value}분`;
  const hours = value / 60;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)}시간`;
}

function formatTotal(key: RhythmSeriesKey, value: number, compact = false) {
  if (key === "bottle") return `${value}ml`;
  if (key === "breast") return `${value}분`;
  if (key === "meal") return `${value}g`;
  return compact ? formatCompactDuration(value) : formatDuration(value);
}

function clockMinute(time: number) {
  const date = new Date(time);
  return date.getHours() * 60 + date.getMinutes();
}

function clockLabel(minute: number) {
  return [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, "0")).join(":");
}

function timelineEnd(event: BabyEvent, start: number, now: number) {
  if (event.eventType === "sleep" || event.eventType === "play") {
    return event.endedAt ? Date.parse(event.endedAt) : now;
  }
  if (event.eventType === "feed" && event.feedingMethod === "breast") {
    return start + ((event.breastLeftMinutes ?? 0) + (event.breastRightMinutes ?? 0)) * 60000;
  }
  return start;
}

const chartPreference = "infant-time-day-chart";

function timelineEntries(events: BabyEvent[], day: RhythmDay, now: Date, packed: boolean) {
  const items = events.flatMap(event => {
    const activity = activityFor(event);
    if (!activity) return [];
    const start = Date.parse(event.occurredAt);
    const end = timelineEnd(event, start, now.getTime());
    const from = start < day.start ? 0 : clockMinute(start);
    const to = end >= day.end ? 1440 : end > start ? Math.max(from, clockMinute(end)) : from;
    const ongoing = !event.endedAt && end < day.end && (event.eventType === "sleep" || event.eventType === "play");
    const time = clockLabel(from) + (ongoing ? " – 지금" : to > from ? " – " + clockLabel(to) : "");
    // A point has no duration. Center its narrow marker on the recorded minute.
    const point = from === to;
    const startMark = packed && point ? Math.max(0, from - 14) : from;
    const endMark = packed && point ? Math.min(1440, from + 14) : to;
    return [{ id: event.id, activity, from, to, startMark, endMark, time, lane: 0, group: { count: 1 } }];
  }).sort((a, b) => a.from - b.from);

  // Overlapping marks share the radius without changing their time.
  const ends: number[] = [];
  let group = { count: 1 };
  const ordered = packed ? [...items].sort((a, b) => a.startMark - b.startMark) : items;
  for (const item of ordered) {
    if (ends.every(end => end <= item.startMark)) {
      ends.length = 0;
      group = { count: 1 };
    }
    while (ends[item.lane] > item.startMark) item.lane++;
    ends[item.lane] = packed ? item.endMark : Math.max(item.to, item.from + 36);
    group.count = ends.length;
    item.group = group;
  }
  return items;
}

function PieSlice({ entry, selected, onSelect }: {
  entry: ReturnType<typeof timelineEntries>[number];
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const { id, from, to, activity, time, startMark, endMark, group, lane } = entry;
  const width = 112 / group.count;
  const radius = 112 - (lane + .5) * width;
  const angle = (startMark + endMark) / 8;
  const dash = `${endMark - startMark} 1440`;
  const label = `${activity.label} ${time}`;
  const iconRadius = group.count === 1 ? 76 : radius;
  return (
    <g className="clock-entry pie-slice" role="button" tabIndex={0} aria-pressed={selected}
      aria-label={label} data-start-minute={from} data-end-minute={to} data-lane={lane}
      onClick={() => onSelect(id)} onKeyDown={e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(id); }
      }}>
      <title>{label}</title>
      <g transform={`rotate(${startMark / 4 - 90})`} fill="none">
        <circle r={radius} stroke={activity.color} strokeWidth={width - 1}
          pathLength="1440" strokeDasharray={dash} />
        {selected && <circle r={radius + width / 2 - 2} stroke="#192839" strokeWidth="4"
          pathLength="1440" strokeDasharray={dash} />}
      </g>
      {to - from >= 100 && width >= 30 && iconRadius >= 60 &&
        <g transform={`rotate(${angle}) translate(0 -${iconRadius}) rotate(${-angle})`} pointerEvents="none">
          <circle r="13" fill="white" />
          <image x="-10" y="-10" width="20" height="20" href={`/icons/${activity.icon}.svg`} />
        </g>}
    </g>
  );
}

function RhythmTimeline({ events, day, now }: { events: BabyEvent[]; day: RhythmDay; now: Date }) {
  const [packed, setPacked] = useState(() => {
    try { return typeof window !== "undefined" && window.localStorage.getItem(chartPreference) === "packed"; }
    catch { return false; }
  });
  function changeMode(next: boolean) {
    setPacked(next);
    try { window.localStorage.setItem(chartPreference, next ? "packed" : "clock"); }
    catch { /* Storage may be disabled in private browsing. */ }
  }
  const [selection, setSelection] = useState<string | null>(null);
  const entries = useMemo(() => timelineEntries(events, day, now, packed), [events, day, now, packed]);
  const index = entries.findIndex(item => item.id === selection);
  const current = index < 0 ? entries.length - 1 : index;
  const selected = entries[current];
  const lanes = entries.reduce((count, item) => Math.max(count, item.lane + 1), 1);
  const width = 36 / lanes;
  const legend = new Set(entries.map(item => item.activity));
  const move = (step: number) => setSelection(entries[(current + step + entries.length) % entries.length].id);
  return (
    <section className="panel today-breakdown" aria-label="오늘의 타임라인">
      <header>
        <div>
          <h1>오늘의 기록</h1>
          <span>{day.fullLabel.split(" · ")[0]}</span>
        </div>
        <button type="button" className="chart-mode-link" onClick={() => changeMode(!packed)}>
          {packed ? "도넛모드로 전환" : "촘촘모드로 전환"}
        </button>
      </header>
      <svg className="day-clock" viewBox="-145 -145 290 290"
        aria-label={packed ? "오늘 24시간 파이 차트" : "자정부터 시계 방향으로 보는 24시간 기록"}>
        {packed ? <circle r="112" fill="#eff3f8" /> : <circle r="94" stroke="#eff3f8" strokeWidth="36" fill="none" />}
        {Array.from({ length: 24 }, (_, hour) => (
          <g key={hour} transform={`rotate(${hour * 15})`} aria-hidden="true">
            <path d={packed ? "M0 -112V0" : "M0 -112V-76"} stroke="white" strokeWidth={hour % 3 ? 1 : 2} />
            {(packed || hour % 3 === 0) && <text y="-127" transform={`rotate(${-hour * 15} 0 -127)`}>{String(hour).padStart(2, "0")}</text>}
          </g>
        ))}
        {packed ? entries.map(entry => (
          <PieSlice key={entry.id} entry={entry} selected={entry === selected} onSelect={setSelection} />
        )) : entries.map(({ id, activity, time, from, to, lane }) => {
          const radius = 112 - width * (lane + .5);
          const duration = to - from;
          return (
            <g key={id} transform={`rotate(${from / 4})`} data-start-minute={from} data-end-minute={to}
              className="clock-entry" onClick={() => setSelection(id)}>
              <title>{`${activity.label} ${time}`}</title>
              {duration > 0 && <circle r={radius} transform="rotate(-90)" fill="none" stroke={activity.color}
                strokeWidth={width - Math.min(2, width / 4)} pathLength="1440" strokeDasharray={`${duration} 1440`} />}
              <circle cy={-radius} r={Math.min(7, width * .42)} fill={activity.color} stroke="white" strokeWidth="2" />
              {id === selected.id && <circle cy={-radius} r={Math.min(10, width * .55)} fill="none" stroke="#25364c" strokeWidth="2" />}
              <circle cy={-radius} r="12" fill="transparent" />
            </g>
          );
        })}
        {packed ? (
          <g transform={`rotate(${clockMinute(now.getTime()) / 4})`} pointerEvents="none">
            <path d="M0 0V-115" stroke="white" strokeWidth="3" />
            <path d="M0 0V-115" stroke="#e63c54" strokeWidth="1.6" />
            <circle r="3" fill="#e63c54" />
            <circle cy="-115" r="3" fill="#e63c54" />
          </g>
        ) : <>
          <path transform={`rotate(${clockMinute(now.getTime()) / 4})`} d="M-4 -71H4L0 -78Z" fill="#25364c" />
          <text y="-14">현재 시각</text>
          <text y="13" className="clock-now">{clockLabel(clockMinute(now.getTime()))}</text>
          <text y="38">{entries.length}건</text>
        </>}
      </svg>
      {selected ? <>
        <div className="clock-selection">
          <button type="button" aria-label="이전 기록" disabled={entries.length === 1} onClick={() => move(-1)}>‹</button>
          <div aria-live="polite">
            <strong><img src={`/icons/${selected.activity.icon}.svg`} alt="" />{selected.activity.label}</strong>
            <span>{selected.time} · {current + 1}/{entries.length}</span>
          </div>
          <button type="button" aria-label="다음 기록" disabled={entries.length === 1} onClick={() => move(1)}>›</button>
        </div>
        <div className="clock-legend">
          {activities.filter(item => legend.has(item)).map(item =>
            <span key={item.icon}><i style={{ background: item.color }} />{item.label}</span>)}
        </div>
      </> : <p className="empty-copy">기록을 남기면 해당 시간에 표시돼요.</p>}
    </section>
  );
}

export function RhythmAnalysisCards({ events }: RhythmAnalysisCardsProps) {
  const [metric, setMetric] = useState<RhythmMetric>("total");
  const [selectedIndex, setSelectedIndex] = useState(6);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const days = useMemo(() => buildRecentDays(now), [now]);
  const buckets = useMemo(() => {
    const byDay = days.map(() => ({ all: [] as BabyEvent[], bottle: [] as BabyEvent[], breast: [] as BabyEvent[],
      meal: [] as BabyEvent[], sleep: [] as BabyEvent[] }));
    for (const event of events) {
      const start = Date.parse(event.occurredAt);
      if (!Number.isFinite(start) || start >= days[6].end) continue;
      const end = timelineEnd(event, start, now.getTime());
      if (start < days[0].start && end <= days[0].start) continue;
      days.forEach((day, index) => {
        const bucket = byDay[index];
        if (start >= day.start && start < day.end) {
          bucket.all.push(event);
          if (event.eventType === "feed") bucket[event.feedingMethod ?? "bottle"].push(event);
          if (event.eventType === "meal") bucket.meal.push(event);
        }
        if (start < day.start && end > day.start) bucket.all.push(event);
        if (event.eventType === "sleep" && start < day.end && (start >= day.start || end > day.start)) {
          bucket.sleep.push(event);
        }
      });
    }
    return byDay;
  }, [days, events, now]);
  const series = useMemo<RhythmSeries[]>(() => seriesMeta.map(meta => ({
    ...meta,
    data: days.map((day, index) => {
      const dayEvents = buckets[index][meta.key];
      return {
        dateKey: day.dateKey, label: day.label,
        total: getTotal(dayEvents, meta.key, now, day),
        interval: getAverageInterval(dayEvents, meta.key),
        hasRecords: dayEvents.length > 0,
      };
    }),
  })), [days, buckets, now]);
  const selectedDay = days[selectedIndex] ?? days[6];
  const visibleSeries = series.filter((item) => item.data.some((datum) => datum.hasRecords));
  const hasRecentRecords = visibleSeries.length > 0;
  return (
    <div className="rhythm-analysis-stack">
      <RhythmTimeline key={days[6].dateKey} events={buckets[6].all} day={days[6]} now={now} />
      {!hasRecentRecords ? (
        <section className="panel rhythm-analysis-empty">
          <img src="/icons/pattern.svg" alt="" />
          <strong>{buckets.some(bucket => bucket.all.length) ? "최근 7일 비교할 기록이 없어요" : "최근 7일 기록이 없어요"}</strong>
          <span>분유·모유·이유식·수면을 기록하면 날짜별 리듬이 표시돼요.</span>
        </section>
      ) : (
      <section className="panel rhythm-analysis-overview">
        <header><h2>최근 7일</h2><span>{selectedDay.fullLabel}</span></header>
        <div className="rhythm-analysis-switch" role="group" aria-label="그래프 기준">
          <button type="button" aria-pressed={metric === "total"} onClick={() => setMetric("total")}>총량</button>
          <button type="button" aria-pressed={metric === "interval"} onClick={() => setMetric("interval")}>평균 간격</button>
        </div>

        <div className="rhythm-series-list" aria-live="polite">
          {visibleSeries.map((item) => {
            const values = item.data.map((datum) => metric === "interval" ? datum.interval ?? 0 : datum.total);
            const maxValue = Math.max(1, ...values);
            const selected = item.data[selectedIndex];
            return (
              <section className={`rhythm-series-card rhythm-series-${item.key}`} key={item.key}>
                <div className="rhythm-series-heading">
                  <span><img src={item.icon} alt="" />{item.label}</span>
                  <strong>{selectedDay.label} · {metric === "interval"
                    ? selected.interval == null ? "간격 계산 전" : formatDuration(selected.interval)
                    : selected.hasRecords ? formatTotal(item.key, selected.total) : "기록 없음"}</strong>
                </div>
                <div className="trend-bars rhythm-combined-bars" role="group" aria-label={`${item.label} ${metric === "interval" ? "평균 간격" : "총량"} 막대그래프`}>
                  {item.data.map((datum, index) => {
                    const value = metric === "interval" ? datum.interval : datum.hasRecords ? datum.total : null;
                    const valueLabel = value == null ? "-" : metric === "interval" ? formatCompactDuration(value) : formatTotal(item.key, value, true);
                    return (
                      <button className={`trend-day rhythm-trend-day${index === selectedIndex ? " selected" : ""}`} key={datum.dateKey} type="button" aria-pressed={index === selectedIndex} onClick={() => setSelectedIndex(index)} aria-label={`${item.label} ${datum.label} ${valueLabel}`}>
                        <span className="trend-stack">
                          <em>{valueLabel}</em>
                          <i className={item.tone} style={{ height: `${value == null ? 0 : (value / maxValue) * 100}%` }} />
                        </span>
                        <span>{datum.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </section>
      )}
    </div>
  );
}
