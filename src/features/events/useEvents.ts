import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { getSupabaseClient } from "../../lib/supabase/client";
import {
  createLocalBaby,
  createLocalEvent,
  deleteLocalEvent,
  deleteLocalAccount,
  getSelectedLocalBabyId,
  joinLocalBaby,
  listLocalBabies,
  listLocalEvents,
  localUser,
  setSelectedLocalBabyId,
  updateLocalBaby,
  updateLocalEvent,
} from "../../lib/storage/localRepository";
import {
  createSupabaseBaby,
  createSupabaseEvent,
  deleteSupabaseEvent,
  deleteSupabaseAccount,
  ensureProfile,
  joinSupabaseBaby,
  listSupabaseBabies,
  listSupabaseEvents,
  mapSupabaseUser,
  updateSupabaseBaby,
  updateSupabaseEvent,
} from "../../lib/storage/supabaseRepository";
import { startOfToday } from "../../lib/time";
import {
  AppUser,
  BabyEvent,
  BabyProfile,
  CreateBabyInput,
  CreateEventInput,
  JoinBabyInput,
  PoopAmount,
  PoopColor,
  SignInInput,
  SignUpInput,
  UpdateEventInput,
  UpdateBabyInput,
} from "../../types";

const overnightSleepNormalizationLocks = new Set<string>();
const ensuredProfileUserIds = new Set<string>();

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

function sortDescending(events: BabyEvent[]) {
  return [...events].sort(
    (left, right) =>
      new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime(),
  );
}

function mergeEvents(current: BabyEvent[], changed: BabyEvent[]) {
  const changedIds = new Set(changed.map((event) => event.id));
  return sortDescending([...changed, ...current.filter((event) => !changedIds.has(event.id))]);
}

function getSleepDurationMinutes(event: BabyEvent, now = new Date()): number {
  if (event.eventType !== "sleep") {
    return 0;
  }

  const start = new Date(event.occurredAt).getTime();
  const end = event.endedAt ? new Date(event.endedAt).getTime() : now.getTime();

  return Math.max(0, Math.round((end - start) / 60000));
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

function removeEventId(input: CreateEventInput | UpdateEventInput): CreateEventInput {
  const { id: _id, ...createInput } = input as UpdateEventInput;
  return createInput;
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
  const sleepEvents = dayEvents.filter((event) => event.eventType === "sleep");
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
    sleepCount: sleepEvents.length,
    sleepMinutes: sleepEvents.reduce((total, event) => total + getSleepDurationMinutes(event), 0),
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
  const sleepEvents = todayEvents.filter((event) => event.eventType === "sleep");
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

  const todaySleepMinutes = sleepEvents.reduce(
    (total, event) => total + getSleepDurationMinutes(event),
    0,
  );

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
    todaySleepCount: sleepEvents.length,
    todaySleepMinutes,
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

export function useEvents() {
  const client = useMemo(() => getSupabaseClient(), []);
  const [user, setUser] = useState<AppUser | null>(null);
  const [babies, setBabies] = useState<BabyProfile[]>([]);
  const [baby, setBaby] = useState<BabyProfile | null>(null);
  const [events, setEvents] = useState<BabyEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const loadForUserPromiseRef = useRef<Promise<void> | null>(null);
  const loadForUserKeyRef = useRef<string | null>(null);
  const loadedVisibleUserIdRef = useRef<string | null>(null);
  const eventRevision = useRef(0);
  const commitEvents = useCallback((update: SetStateAction<BabyEvent[]>) => {
    eventRevision.current += 1;
    setEvents(update);
  }, []);

  const selectedBabyStorageKey = useCallback(
    (userId: string) => `infant-time-selected-baby-${userId}`,
    [],
  );

  const normalizeOvernightSleep = useCallback(
    async (nextUser: AppUser, nextBaby: BabyProfile, nextEvents: BabyEvent[]) => {
      const todayStart = startOfToday();
      const midnightIso = todayStart.toISOString();
      const lockKey = `${nextBaby.id}:${midnightIso}`;
      const openSleeps = nextEvents.filter((event) => event.eventType === "sleep" && !event.endedAt);
      const overnightSleeps = openSleeps.filter(
        (event) => new Date(event.occurredAt).getTime() < todayStart.getTime(),
      );

      if (overnightSleeps.length === 0) {
        return nextEvents;
      }

      const midnightOpenSleep =
        openSleeps.find((event) => new Date(event.occurredAt).getTime() === todayStart.getTime()) ?? null;

      if (overnightSleepNormalizationLocks.has(lockKey)) {
        return nextEvents;
      }

      overnightSleepNormalizationLocks.add(lockKey);

      const closeInputs: UpdateEventInput[] = overnightSleeps.map((sleep) => ({
        id: sleep.id,
        babyId: sleep.babyId,
        eventType: sleep.eventType,
        occurredAt: sleep.occurredAt,
        endedAt: midnightIso,
        amountMl: sleep.amountMl,
        feedingMethod: sleep.feedingMethod,
        breastLeftMinutes: sleep.breastLeftMinutes,
        breastRightMinutes: sleep.breastRightMinutes,
        diaperType: sleep.diaperType,
        poopAmount: sleep.poopAmount,
        poopColor: sleep.poopColor,
        medicineName: sleep.medicineName,
        medicineDose: sleep.medicineDose,
        medicineNextAt: sleep.medicineNextAt,
        temperatureC: sleep.temperatureC,
        temperatureLocation: sleep.temperatureLocation,
        mealName: sleep.mealName,
        mealAmountG: sleep.mealAmountG,
        mealReaction: sleep.mealReaction,
        note: sleep.note,
      }));

      try {
        const closedSleeps = await Promise.all(
          closeInputs.map((input) =>
            client && !nextUser.isLocal
              ? updateSupabaseEvent(client, input)
              : updateLocalEvent(input),
          ),
        );
        const closedSleepMap = new Map(closedSleeps.map((sleep) => [sleep.id, sleep]));
        const nextNormalizedEvents = nextEvents.map((event) => closedSleepMap.get(event.id) ?? event);

        if (midnightOpenSleep) {
          return sortDescending(nextNormalizedEvents);
        }

        const createInput: CreateEventInput = {
          babyId: nextBaby.id,
          eventType: "sleep",
          occurredAt: midnightIso,
          note: overnightSleeps[0]?.note,
        };
        const createdSleep =
          client && !nextUser.isLocal
            ? await createSupabaseEvent(client, nextUser.id, createInput)
            : await createLocalEvent(createInput);

        return sortDescending([createdSleep, ...nextNormalizedEvents]);
      } finally {
        overnightSleepNormalizationLocks.delete(lockKey);
      }
    },
    [client],
  );

  const loadEventsForBaby = useCallback(
    async (nextUser: AppUser, nextBaby: BabyProfile) => {
      const nextEvents =
        client && !nextUser.isLocal
          ? await listSupabaseEvents(client, nextBaby.id)
          : await listLocalEvents(nextBaby.id);

      let normalizedEvents = nextEvents;
      try {
        normalizedEvents = await normalizeOvernightSleep(nextUser, nextBaby, nextEvents);
      } catch (error) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "자정 경계의 수면 기록을 자동으로 보정하지 못했습니다.",
        );
      }

      setBaby(nextBaby);
      commitEvents(normalizedEvents);
    },
    [client, commitEvents, normalizeOvernightSleep],
  );

  const loadForUser = useCallback(
    async (nextUser: AppUser, options?: { silent?: boolean }) => {
      const loadKey = `${nextUser.id}:${options?.silent ? "silent" : "visible"}`;
      if (loadForUserKeyRef.current === loadKey && loadForUserPromiseRef.current) {
        return loadForUserPromiseRef.current;
      }

      const loadPromise = (async () => {
        if (!options?.silent && loadedVisibleUserIdRef.current === nextUser.id) {
          return;
        }

        if (!options?.silent) {
          setIsLoading(true);
        }

        setErrorMessage(null);

        try {
          if (client && !nextUser.isLocal) {
            if (!ensuredProfileUserIds.has(nextUser.id)) {
              await ensureProfile(client, nextUser);
              ensuredProfileUserIds.add(nextUser.id);
            }

            const nextBabies = await listSupabaseBabies(client, nextUser.id);
            const savedBabyId = window.localStorage.getItem(selectedBabyStorageKey(nextUser.id));
            const nextBaby =
              nextBabies.find((item) => item.id === savedBabyId) ?? nextBabies[0] ?? null;

            setBabies(nextBabies);
            if (nextBaby) {
              setBaby(nextBaby);
              commitEvents([]);
              await loadEventsForBaby(nextUser, nextBaby);
            } else {
              setBaby(null);
              commitEvents([]);
            }
            if (!options?.silent) {
              loadedVisibleUserIdRef.current = nextUser.id;
            }
            return;
          }

          const nextBabies = await listLocalBabies();
          const savedBabyId = await getSelectedLocalBabyId();
          const nextBaby = nextBabies.find((item) => item.id === savedBabyId) ?? nextBabies[0] ?? null;

          setBabies(nextBabies);
          if (nextBaby) {
            setBaby(nextBaby);
            commitEvents([]);
            await loadEventsForBaby(nextUser, nextBaby);
          } else {
            setBaby(null);
            commitEvents([]);
          }
          if (!options?.silent) {
            loadedVisibleUserIdRef.current = nextUser.id;
          }
        } catch (error) {
          setErrorMessage(error instanceof Error ? error.message : "데이터를 불러오지 못했습니다.");
        } finally {
          if (!options?.silent) {
            setIsLoading(false);
          }
        }
      })();

      loadForUserKeyRef.current = loadKey;
      loadForUserPromiseRef.current = loadPromise;

      try {
        await loadPromise;
      } finally {
        if (loadForUserPromiseRef.current === loadPromise) {
          loadForUserPromiseRef.current = null;
          loadForUserKeyRef.current = null;
        }
      }
    },
    [client, commitEvents, loadEventsForBaby, selectedBabyStorageKey],
  );

  useEffect(() => {
    if (!client) {
      setIsLoading(false);
      return;
    }

    let mounted = true;

    client.auth.getSession().then(({ data }) => {
      if (!mounted) {
        return;
      }

      const sessionUser = data.session?.user;
      if (!sessionUser) {
        setIsLoading(false);
        return;
      }

      const nextUser = mapSupabaseUser(sessionUser);
      setUser(nextUser);
      void loadForUser(nextUser);
    });

    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      const sessionUser = session?.user;

      if (!sessionUser) {
        loadedVisibleUserIdRef.current = null;
        setUser(null);
        setBabies([]);
        setBaby(null);
        commitEvents([]);
        setIsLoading(false);
        return;
      }

      const nextUser = mapSupabaseUser(sessionUser);
      setUser(nextUser);
      void loadForUser(nextUser);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [client, commitEvents, loadForUser]);

  const syncedBabyId = baby?.id;
  const syncedUserId = user?.isLocal ? null : user?.id;
  useEffect(() => {
    if (!client || !syncedBabyId || !syncedUserId) return;

    const remote = client;
    const babyId = syncedBabyId;
    const selectionKey = selectedBabyStorageKey(syncedUserId);
    let active = true;
    let pending = false;
    let refreshing = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function scheduleRefresh() {
      if (!active) return;
      pending = true;
      if (!refreshing && timer === undefined) {
        timer = setTimeout(() => void refresh(), 150);
      }
    }

    async function refresh() {
      timer = undefined;
      if (!active) return;
      pending = false;
      refreshing = true;
      const revision = eventRevision.current;
      try {
        const fresh = await listSupabaseEvents(remote, babyId);
        const selectedId = window.localStorage.getItem(selectionKey);
        if (active && (!selectedId || selectedId === babyId)) {
          if (revision === eventRevision.current) {
            commitEvents(fresh);
          } else {
            pending = true;
          }
        }
      } catch (error) {
        console.warn("공유 기록을 새로고침하지 못했습니다.", error);
      } finally {
        refreshing = false;
        if (pending) scheduleRefresh();
      }
    }

    const channel = remote.channel(`baby-events:${babyId}`, { config: { private: true } });
    void remote.realtime.setAuth().then(() => {
      if (!active) return;
      channel.on("broadcast", { event: "events_changed" }, scheduleRefresh)
        .subscribe((status) => {
          if (status === "SUBSCRIBED") scheduleRefresh();
        });
    }).catch((error) => console.warn("공유 기록을 구독하지 못했습니다.", error));

    const onVisible = () => {
      if (document.visibilityState === "visible") scheduleRefresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", scheduleRefresh);

    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", scheduleRefresh);
      void remote.removeChannel(channel);
    };
  }, [client, commitEvents, selectedBabyStorageKey, syncedBabyId, syncedUserId]);

  const [summaryNow, setSummaryNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      const current = new Date();
      setSummaryNow(current);
      clearTimeout(timer);
      const midnight = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1);
      timer = setTimeout(refresh, Math.min(60000, midnight.getTime() - current.getTime()));
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const summary = useMemo(() => buildSummary(events, summaryNow), [events, summaryNow]);

  async function signUp(input: SignUpInput) {
    if (!client) {
      setErrorMessage("로그인 서버 설정이 없어 회원가입을 사용할 수 없습니다.");
      return;
    }

    setErrorMessage(null);

    const { data, error } = await client.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: {
          name: input.name,
        },
      },
    });

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    if (!data.session) {
      const { data: signInData, error: signInError } = await client.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });

      if (signInError || !signInData.user) {
        setErrorMessage(
          "회원가입은 완료됐지만 이메일 확인이 필요합니다. Supabase Email Provider에서 Confirm email을 비활성화해 주세요.",
        );
        return;
      }

      const nextUser = mapSupabaseUser(signInData.user);
      setUser(nextUser);
      await loadForUser(nextUser);
      return;
    }

    const sessionUser = data.session.user;

    if (sessionUser) {
      const nextUser = mapSupabaseUser(sessionUser);
      setUser(nextUser);
      await loadForUser(nextUser);
    }
  }

  async function signIn(input: SignInInput) {
    if (!client) {
      setErrorMessage("로그인 서버 설정이 없어 로그인할 수 없습니다.");
      return;
    }

    setErrorMessage(null);

    const { data, error } = await client.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (error) {
      setErrorMessage(error.message);
      return;
    }

    if (data.user) {
      const nextUser = mapSupabaseUser(data.user);
      setUser(nextUser);
      await loadForUser(nextUser);
    }
  }

  async function useLocalPreview() {
    setUser(localUser);
    await loadForUser(localUser);
  }

  async function signOut() {
    if (client && user && !user.isLocal) {
      await client.auth.signOut();
    }

    setUser(null);
    setBabies([]);
    setBaby(null);
    commitEvents([]);
    loadedVisibleUserIdRef.current = null;
  }

  async function deleteAccount() {
    if (!user) {
      return;
    }

    setErrorMessage(null);

    try {
      if (client && !user.isLocal) {
        await deleteSupabaseAccount(client);
        await client.auth.signOut().catch(() => undefined);
        window.localStorage.removeItem(selectedBabyStorageKey(user.id));
        setUser(null);
        loadedVisibleUserIdRef.current = null;
      } else {
        await deleteLocalAccount();
        setUser(null);
        loadedVisibleUserIdRef.current = null;
      }

      setBabies([]);
      setBaby(null);
      commitEvents([]);

    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "회원 탈퇴를 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      );
    }
  }

  async function createBaby(input: CreateBabyInput) {
    if (!user) {
      return;
    }

    setErrorMessage(null);

    try {
      const created =
        client && !user.isLocal
          ? await createSupabaseBaby(client, user.id, input)
          : await createLocalBaby(input);

      setBabies((current) => [...current, created]);
      setBaby(created);
      commitEvents([]);
      if (client && !user.isLocal) {
        window.localStorage.setItem(selectedBabyStorageKey(user.id), created.id);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "아기 정보를 저장하지 못했습니다.");
    }
  }

  async function updateBaby(input: UpdateBabyInput) {
    if (!user || !baby) {
      return;
    }

    setErrorMessage(null);

    try {
      const updated =
        client && !user.isLocal
          ? await updateSupabaseBaby(client, input)
          : await updateLocalBaby(input);

      setBabies((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setBaby(updated);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "아기 정보를 수정하지 못했습니다.");
    }
  }

  async function joinBaby(input: JoinBabyInput) {
    if (!user) {
      return;
    }

    setErrorMessage(null);

    try {
      const joined =
        client && !user.isLocal
          ? await joinSupabaseBaby(client, user.id, input)
          : await joinLocalBaby(input);

      setBabies((current) => {
        if (current.some((item) => item.id === joined.id)) {
          return current;
        }

        return [...current, joined];
      });
      if (client && !user.isLocal) {
        window.localStorage.setItem(selectedBabyStorageKey(user.id), joined.id);
      }
      await loadEventsForBaby(user, joined);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "아기 코드를 등록하지 못했습니다.");
    }
  }

  async function selectBaby(babyId: string) {
    if (!user) {
      return;
    }

    const selected = babies.find((item) => item.id === babyId);
    if (!selected) {
      return;
    }

    setErrorMessage(null);

    try {
      if (client && !user.isLocal) {
        window.localStorage.setItem(selectedBabyStorageKey(user.id), selected.id);
      } else {
        await setSelectedLocalBabyId(selected.id);
      }

      await loadEventsForBaby(user, selected);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "아기 데이터를 불러오지 못했습니다.");
    }
  }

  async function addEvent(input: CreateEventInput): Promise<BabyEvent[]> {
    if (!user || !baby) {
      throw new Error("기록을 저장할 사용자 또는 아기 정보가 없습니다.");
    }

    setErrorMessage(null);

    try {
      const inputs = splitSleepInputByLocalMidnight(input);
      const created = await Promise.all(
        inputs.map((nextInput) =>
          client && !user.isLocal
            ? createSupabaseEvent(client, user.id, nextInput)
            : createLocalEvent(nextInput),
        ),
      );

      commitEvents((current) => mergeEvents(current, created));
      return created;
    } catch (error) {
      const message = error instanceof Error ? error.message : "기록을 저장하지 못했습니다.";
      setErrorMessage(message);
      throw error instanceof Error ? error : new Error(message);
    }
  }

  async function updateEvent(input: UpdateEventInput): Promise<BabyEvent[]> {
    if (!user || !baby) {
      throw new Error("기록을 수정할 사용자 또는 아기 정보가 없습니다.");
    }

    setErrorMessage(null);

    try {
      const sleepSegments = splitSleepInputByLocalMidnight(removeEventId(input));

      if (sleepSegments.length > 1) {
        const [firstSegment, ...remainingSegments] = sleepSegments;
        const updatedInput: UpdateEventInput = { ...firstSegment, id: input.id };
        const updated =
          client && !user.isLocal
            ? await updateSupabaseEvent(client, updatedInput)
            : await updateLocalEvent(updatedInput);
        const created = await Promise.all(
          remainingSegments.map((nextInput) =>
            client && !user.isLocal
              ? createSupabaseEvent(client, user.id, nextInput)
              : createLocalEvent(nextInput),
          ),
        );

        commitEvents((current) => mergeEvents(current, [updated, ...created]));
        return [updated, ...created];
      }

      const updated =
        client && !user.isLocal
          ? await updateSupabaseEvent(client, input)
          : await updateLocalEvent(input);

      commitEvents((current) =>
        sortDescending(current.map((event) => (event.id === updated.id ? updated : event))),
      );
      return [updated];
    } catch (error) {
      const message = error instanceof Error ? error.message : "기록을 수정하지 못했습니다.";
      setErrorMessage(message);
      throw error instanceof Error ? error : new Error(message);
    }
  }

  async function deleteEvent(eventId: string): Promise<void> {
    if (!user) {
      throw new Error("기록을 삭제할 사용자 정보가 없습니다.");
    }

    setErrorMessage(null);

    try {
      if (client && !user.isLocal) {
        await deleteSupabaseEvent(client, eventId);
      } else {
        await deleteLocalEvent(eventId);
      }

      commitEvents((current) => current.filter((event) => event.id !== eventId));
    } catch (error) {
      const message = error instanceof Error ? error.message : "기록을 삭제하지 못했습니다.";
      setErrorMessage(message);
      throw error instanceof Error ? error : new Error(message);
    }
  }

  async function refreshData() {
    if (!user) {
      return;
    }

    await loadForUser(user, { silent: true });
  }

  return {
    user,
    babies,
    baby,
    events,
    isLoading,
    errorMessage,
    summary,
    hasSupabase: Boolean(client),
    signUp,
    signIn,
    useLocalPreview,
    signOut,
    deleteAccount,
    createBaby,
    updateBaby,
    joinBaby,
    selectBaby,
    addEvent,
    updateEvent,
    deleteEvent,
    refreshData,
  };
}
