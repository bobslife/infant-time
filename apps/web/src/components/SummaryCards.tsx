import { useEffect, useState } from "react";
import { activities } from "../features/events/activities";
import type { EventSummary } from "@infant-time/core/summary";
import { formatAge, formatDurationMinutes, formatTime } from "@infant-time/core/time";
import { BabyEvent, BabyProfile, EventType, FeedingMethod } from "@infant-time/shared/types";

interface SummaryCardsProps {
  previewEmptyIntake?: boolean;
  baby: BabyProfile;
  events: BabyEvent[];
  feedIntervalMinutes: number;
  summary: EventSummary;
  onFeedIntervalChange: (minutes: number) => void;
  onQuickAdd: (eventType: EventType, feedingMethod?: FeedingMethod) => void;
  onWakeSleep: () => void;
  onEndPlay: () => void;
}

const feedIntervalPresets = [180, 210, 240, 270, 300];

function getElapsedMinutes(value: string | null, now: Date): number | null {
  if (!value) {
    return null;
  }

  return Math.max(0, Math.floor((now.getTime() - new Date(value).getTime()) / 60000));
}

function formatElapsedTitle(lastFeedAt: string | null, now: Date): string {
  if (!lastFeedAt) {
    return "기록 없음";
  }

  const elapsedMinutes = getElapsedMinutes(lastFeedAt, now) ?? 0;
  return elapsedMinutes ? `${formatDurationMinutes(elapsedMinutes)} 전` : "방금 전";
}

function getFeedProgress(lastFeedAt: string | null, intervalMinutes: number, now: Date): number {
  const elapsedMinutes = getElapsedMinutes(lastFeedAt, now);

  if (elapsedMinutes === null) {
    return 0;
  }

  return Math.min(100, Math.max(0, Math.round((elapsedMinutes / intervalMinutes) * 100)));
}

function formatFeedCountdown(lastFeedAt: string | null, intervalMinutes: number, now: Date): string {
  if (!lastFeedAt) {
    return "첫 수유를 기록해 주세요";
  }

  const nextFeedAt = new Date(new Date(lastFeedAt).getTime() + intervalMinutes * 60000);
  const diffMinutes = Math.ceil((nextFeedAt.getTime() - now.getTime()) / 60000);

  if (diffMinutes === 0) {
    return "지금 수유 예정";
  }

  if (diffMinutes <= 0) {
    return `수유 시간이 ${formatDurationMinutes(Math.abs(diffMinutes))} 지났어요`;
  }

  return `${formatDurationMinutes(diffMinutes)} 후 수유 예정`;
}

export function SummaryCards({
  previewEmptyIntake = false,
  baby,
  events,
  feedIntervalMinutes,
  summary,
  onFeedIntervalChange,
  onQuickAdd,
  onWakeSleep,
  onEndPlay,
}: SummaryCardsProps) {
  const [now, setNow] = useState(() => new Date());
  const [intervalOpen, setIntervalOpen] = useState(false);
  const ongoingPlay = events.find((event) => event.eventType === "play" && !event.endedAt) ?? null;
  const intakeTypes = previewEmptyIntake
    ? ["meal", "feed"]
    : [summary.todayMealCount > 0 ? "meal" : null, summary.lastFeedAt ? "feed" : null].filter(Boolean);
  const feedProgress = getFeedProgress(summary.lastFeedAt, feedIntervalMinutes, now);
  const lastFeedTitle = formatElapsedTitle(summary.lastFeedAt, now);
  const lastMealTitle = formatElapsedTitle(summary.lastMealAt, now);
  const lastFeedDescription = summary.lastFeedAt
    ? formatTime(summary.lastFeedAt)
    : "수유 기록을 남기면 다음 예측이 표시됩니다.";
  const lastMealDescription = summary.lastMealAt
    ? `${formatTime(summary.lastMealAt)} · ${summary.lastMealAmountG == null ? "양 미입력" : `${summary.lastMealAmountG}g`}`
    : "이유식 기록을 남기면 오늘의 흐름이 표시됩니다.";
  const lastFeedDetail =
    summary.lastFeedingMethod === "breast"
      ? `모유 · 왼쪽 ${summary.lastBreastLeftMinutes ?? 0}분 · 오른쪽 ${summary.lastBreastRightMinutes ?? 0}분`
      : `분유 · ${summary.lastFeedAmountMl ?? 0}ml`;
  const nextFeedCopy = formatFeedCountdown(summary.lastFeedAt, feedIntervalMinutes, now);
  const visibleFeedIntervalPresets = feedIntervalPresets.includes(feedIntervalMinutes)
    ? feedIntervalPresets
    : [...feedIntervalPresets, feedIntervalMinutes].sort((left, right) => left - right);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const tomorrowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const todayFeedEvents = events.filter((event) => {
    if (event.eventType !== "feed") return false;
    const occurredAt = new Date(event.occurredAt).getTime();
    return occurredAt >= todayStart && occurredAt < tomorrowStart;
  });
  const hasTodayBottleFeed = todayFeedEvents.some(
    (event) => (event.feedingMethod ?? "bottle") === "bottle",
  );
  const hasTodayBreastFeed = todayFeedEvents.some((event) => event.feedingMethod === "breast");
  const sleepDurationLabel = summary.todaySleepMinutes > 0 ? formatDurationMinutes(summary.todaySleepMinutes) : "아직 기록이 없어요";
  const todayTemperature = events.find(event => event.eventType === "temperature" &&
    Date.parse(event.occurredAt) >= todayStart && Date.parse(event.occurredAt) < tomorrowStart)?.temperatureC;
  const extras = [
    summary.todayDiaperCount && `기저귀 ${summary.todayDiaperCount}회`,
    summary.todayPlayCount && `놀이 ${formatDurationMinutes(summary.todayPlayMinutes)}`,
    summary.todayBathCount && `목욕 ${summary.todayBathCount}회`,
    summary.todayMedicineCount && `약 ${summary.todayMedicineCount}회`,
    todayTemperature != null ? `체온 ${todayTemperature.toFixed(1)}°C` : null,
  ].filter(Boolean);
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return (
    <>
      <section className="panel home-quick-section" aria-label="빠른 기록">
        <header className="home-identity">
          <h1 className="baby-title-with-profile">
            <img className="baby-title-profile" width="36" height="36"
              src={baby.gender === "boy" ? "/images/default-profile-boy.png" : "/images/default-profile-girl.png"}
              alt={baby.gender === "boy" ? "남아 기본 프로필" : "여아 기본 프로필"} />
            <span>{baby.name}</span>
          </h1>
          <span>{formatAge(baby.birthDate, now)}</span>
        </header>
        <div className="home-quick-grid">
          {activities.map(item => {
            const playing = item.type === "play" && ongoingPlay;
            const sleeping = item.type === "sleep" && summary.activeSleepStartedAt;
            return (
              <button key={item.icon} type="button" className={playing || sleeping ? "running" : ""}
                onClick={playing ? onEndPlay : () => onQuickAdd(item.type, item.method)}>
                <img alt="" src={`/icons/${item.icon}.svg`} width="30" height="30" />
                {playing ? "놀이 종료" : sleeping ? "수면 중" : item.label}
                {playing ? <small>{formatDurationMinutes(getElapsedMinutes(playing.occurredAt, now) ?? 0)}</small> : null}
              </button>
            );
          })}
        </div>
      </section>
      <section className="hero" aria-label="오늘 요약">
        {!intakeTypes.length && !summary.todaySleepCount && !summary.activeSleepStartedAt && !extras.length ?
          <p className="empty-copy">위에서 첫 기록을 남기면 여기에 오늘의 변화가 보여요.</p> : null}
        {previewEmptyIntake ? <p className="intake-preview-notice">기록 없음 미리보기 · 저장된 기록은 그대로 유지돼요</p> : null}
        {intakeTypes.map((intakeType) => {
          const isMeal = intakeType === "meal";
          const hasTodayRecords = isMeal ? summary.todayMealCount > 0 : summary.todayFeedCount > 0;
          if (previewEmptyIntake) {
            return (
              <div key={intakeType} className={`status-card intake-empty-card ${isMeal ? "meal" : ""}`}>
                <img src={isMeal ? "/icons/babyfood.svg" : "/icons/feeding.svg"} alt="" />
                <div>
                  <span>{isMeal ? "오늘 이유식" : "오늘 수유"}</span>
                  <strong>{isMeal ? "오늘 이유식 기록이 없어요" : "오늘 분유·모유 수유 기록이 없어요"}</strong>
                  <small>첫 기록을 남기면 오늘의 양과 횟수가 표시돼요.</small>
                </div>
                <button type="button" onClick={() => onQuickAdd(isMeal ? "meal" : "feed")}>{isMeal ? "이유식 기록" : "수유 기록"}</button>
              </div>
            );
          }
          return (
            <div key={intakeType} className="status-card">
              <div className="intake-status-overview">
                <div className="status-card-section status-current">
                  <div className="status-card-heading">
                    <span>{isMeal ? "마지막 이유식" : "마지막 수유"}</span>
                  </div>
                  <strong>{isMeal ? lastMealTitle : lastFeedTitle}</strong>
                  <small>
                    {isMeal
                      ? lastMealDescription
                      : summary.lastFeedAt
                        ? `${lastFeedDescription} · ${lastFeedDetail}`
                        : lastFeedDescription}
                  </small>
                </div>

                {hasTodayRecords ? <div className="status-card-section intake-today-total">
                  <div className="status-card-heading"><span>{isMeal ? "오늘 이유식" : "오늘 수유"}</span></div>
                  {isMeal ? (
                    <strong>{summary.todayMealCount > 0 ? `${summary.todayMealTotalG}g` : "기록 없음"}</strong>
                  ) : hasTodayBottleFeed || hasTodayBreastFeed ? (
                    <strong className="intake-total-values">
                      {hasTodayBottleFeed ? <span>분유 {summary.todayFeedTotalMl}ml</span> : null}
                      {hasTodayBreastFeed ? <span>모유 {summary.todayBreastMinutes}분</span> : null}
                    </strong>
                  ) : <strong>기록 없음</strong>}
                  <small>{isMeal
                    ? summary.todayMealCount > 0 ? `${summary.todayMealCount}회` : "오늘 기록을 남겨주세요"
                    : summary.todayFeedCount > 0 ? `총 ${summary.todayFeedCount}회` : "오늘 기록을 남겨주세요"}</small>
                </div> : null}
              </div>

              {!isMeal ? (
                <div className="status-next" data-gender={baby.gender}>
                  <button type="button" aria-expanded={intervalOpen} aria-controls="feeding-interval"
                    onClick={() => setIntervalOpen(open => !open)}>
                    <span>다음 수유 예측 · {formatDurationMinutes(feedIntervalMinutes)} 기준</span>
                    <strong>{nextFeedCopy}</strong>
                    <span className="interval-edit">{intervalOpen ? "닫기" : "간격 변경"}</span>
                  </button>
                  <div className="feed-progress" aria-hidden="true">
                    <i style={{ width: `${feedProgress}%` }} />
                  </div>
                  <div id="feeding-interval" hidden={!intervalOpen}>
                    <div className="feed-interval-chips" aria-label="수유 간격 기준">
                      {visibleFeedIntervalPresets.map((minutes) => (
                        <button
                          aria-pressed={feedIntervalMinutes === minutes}
                          className={feedIntervalMinutes === minutes ? "active" : ""}
                          key={minutes}
                          type="button"
                          onClick={() => { onFeedIntervalChange(minutes); setIntervalOpen(false); }}
                        >
                          {formatDurationMinutes(minutes)}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
        {summary.todaySleepCount > 0 || summary.activeSleepStartedAt ? <div className="status-card home-sleep-card">
          <div className="intake-status-overview">
            <div className="status-card-section">
              <div className="status-card-heading"><span>현재 수면 상태</span></div>
              <strong>{summary.activeSleepStartedAt ? "수면 중" : "깨어있음"}</strong>
              {summary.activeSleepStartedAt ? (
                <small>{`${formatDurationMinutes(getElapsedMinutes(summary.activeSleepStartedAt, now) ?? 0)}째 수면 중`}</small>
              ) : null}
            </div>
            <div className="status-card-section intake-today-total">
              <div className="status-card-heading"><span>오늘 수면</span></div>
              <strong>{sleepDurationLabel}</strong>
              <small>{summary.todaySleepCount > 0 ? `총 ${summary.todaySleepCount}회` : "오늘 기록을 남겨주세요"}</small>
            </div>
          </div>
          {summary.activeSleepStartedAt ? (
            <div className="sleep-actions">
              <button type="button" className="sleep-edit-start" onClick={() => onQuickAdd("sleep")}>시작 시간 수정</button>
              <button className="sleep-wake-button" type="button" onClick={onWakeSleep}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <span>깨우기</span>
              </button>
            </div>
          ) : null}
        </div> : null}
        {extras.length ? <div className="daily-extras">{extras.map(value => <span key={String(value)}>{value}</span>)}</div> : null}
      </section>
    </>
  );
}
