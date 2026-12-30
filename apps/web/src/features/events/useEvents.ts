import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { buildSummary, splitSleepInputByLocalMidnight } from "@infant-time/core/summary";
import { getSupabaseClient } from "@infant-time/supabase/client";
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
} from "@infant-time/core/localRepository";
import {
  createSupabaseBaby,
  createSupabaseEvent,
  deleteSupabaseEvent,
  deleteSupabaseAccount,
  ensureProfile,
  joinSupabaseBaby,
  listSupabaseBabies,
  syncSupabaseEvents,
  mapSupabaseUser,
  updateSupabaseBaby,
  updateSupabaseEvent,
} from "@infant-time/supabase/supabaseRepository";

import {
  AppUser,
  BabyEvent,
  BabyProfile,
  CreateBabyInput,
  CreateEventInput,
  JoinBabyInput,
  SignInInput,
  SignUpInput,
  UpdateEventInput,
  UpdateBabyInput,
} from "@infant-time/shared/types";

import { pruneUserEventCache, readEventCache, removeEventCache, writeEventCache } from "./eventCache";
import { EventFeed } from "./eventFeed";

const project = import.meta.env.VITE_SUPABASE_URL as string;
interface EventSession {
  user: AppUser;
  babies: BabyProfile[];
  selection?: { babyId: string; feed: EventFeed };
  listRequest: number;
  profileEnsured: boolean;
}

function savedSelection(userId: string) {
  try { return window.localStorage.getItem(`infant-time-selected-baby-${userId}`); }
  catch { return null; }
}

function saveSelection(userId: string, babyId: string | null) {
  const key = `infant-time-selected-baby-${userId}`;
  try {
    if (babyId) window.localStorage.setItem(key, babyId);
    else window.localStorage.removeItem(key);
  } catch { /* Selection remains available in memory. */ }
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

function removeEventId(input: CreateEventInput | UpdateEventInput): CreateEventInput {
  const { id: _id, expectedSleepStart: _expected, ...createInput } = input as UpdateEventInput;
  return createInput;
}

export function useEvents() {
  const client = useMemo(() => getSupabaseClient(), []);
  const [user, setUser] = useState<AppUser | null>(null);
  const [babies, setBabies] = useState<BabyProfile[]>([]);
  const [baby, setBaby] = useState<BabyProfile | null>(null);
  const [events, setEvents] = useState<BabyEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const sessionRef = useRef<EventSession | null>(null);
  const [feed, setFeed] = useState<EventFeed | null>(null);

  const clearSelection = useCallback((session: EventSession) => {
    session.selection?.feed.dispose();
    session.selection = undefined;
    setFeed(null);
    setBaby(null);
    setEvents([]);
  }, []);

  const endSession = useCallback(() => {
    const previous = sessionRef.current;
    sessionRef.current = null;
    if (previous) clearSelection(previous);
    setUser(null);
    setBabies([]);
    setErrorMessage(null);
    setIsLoading(false);
    if (previous && !previous.user.isLocal) return pruneUserEventCache(project, previous.user.id);
  }, [clearSelection]);

  const selectAuthorizedBaby = useCallback(function activate(session: EventSession, selected: BabyProfile, useCache = true): Promise<void> {
    if (sessionRef.current !== session) return Promise.resolve();
    setBaby(selected);
    if (session.selection?.babyId === selected.id) return session.selection.feed.refresh();
    session.selection?.feed.dispose();
    setEvents([]);
    setIsLoading(true);
    const remote = session.user.isLocal ? null : client;
    const key: [string, string, string] = [project, session.user.id, selected.id];
    const nextFeed = new EventFeed({
      readCache: remote && useCache ? () => readEventCache(key) : undefined,
      writeCache: remote ? (snapshot) => void writeEventCache(key, snapshot) : undefined,
      synchronize: remote
        ? (snapshot) => syncSupabaseEvents(remote, selected.id, snapshot)
        : async () => ({ events: await listLocalEvents(selected.id), versions: {} }),
      show: setEvents,
      ready: () => setIsLoading(false),
      failed: (error) => setErrorMessage(error instanceof Error ? error.message : "데이터를 불러오지 못했습니다."),
      revoked: () => {
        void removeEventCache(key);
        session.listRequest++;
        session.babies = session.babies.filter((item) => item.id !== selected.id);
        setBabies(session.babies);
        clearSelection(session);
        setIsLoading(false);
        const fallback = session.babies[0];
        // The fallback list can be stale. Revalidate its records before displaying anything.
        if (fallback) void activate(session, fallback, false);
      },
    });
    session.selection = { babyId: selected.id, feed: nextFeed };
    setFeed(nextFeed);
    return nextFeed.refresh();
  }, [client, clearSelection]);

  const loadBabies = useCallback(async (session: EventSession, requestedId?: string) => {
    const request = ++session.listRequest;
    const current = () => sessionRef.current === session && session.listRequest === request;
    const remote = !session.user.isLocal && client;
    setErrorMessage(null);
    try {
      const list = remote ? await listSupabaseBabies(remote, session.user.id) : await listLocalBabies();
      if (!current()) return;
      if (remote) {
        void pruneUserEventCache(project, session.user.id, list.map((item) => item.id));
        // Both ownership and membership have a foreign key to profiles.
        if (!list.length && !session.profileEnsured) await ensureProfile(remote, session.user);
        if (!current()) return;
        session.profileEnsured = true;
      }
      const savedId = requestedId ?? (remote
        ? session.selection?.babyId ?? savedSelection(session.user.id)
        : await getSelectedLocalBabyId());
      if (!current()) return;
      session.babies = list;
      setBabies(list);
      const selected = list.find((item) => item.id === savedId) ?? list[0];
      if (!selected) {
        clearSelection(session);
        setIsLoading(false);
        return;
      }
      if (remote && requestedId) saveSelection(session.user.id, selected.id);
      await selectAuthorizedBaby(session, selected);
    } catch (error) {
      if (current()) {
        setErrorMessage(error instanceof Error ? error.message : "데이터를 불러오지 못했습니다.");
        setIsLoading(false);
      }
    }
  }, [client, clearSelection, selectAuthorizedBaby]);

  const startSession = useCallback((nextUser: AppUser) => {
    const previous = sessionRef.current;
    if (previous?.user.id === nextUser.id && previous.user.isLocal === nextUser.isLocal) return;
    if (previous) void endSession();
    const session: EventSession = { user: nextUser, listRequest: 0, babies: [], profileEnsured: false };
    sessionRef.current = session;
    setUser(nextUser);
    setIsLoading(true);
    void loadBabies(session);
  }, [endSession, loadBabies]);

  useEffect(() => {
    let active = true;
    if (!client) setIsLoading(false);
    // INITIAL_SESSION supplies the persisted identity as well as later sign-in/out events.
    const listener = client?.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (session?.user) startSession(mapSupabaseUser(session.user));
      else if (!sessionRef.current?.user.isLocal) void endSession();
    });
    return () => {
      active = false;
      listener?.data.subscription.unsubscribe();
      sessionRef.current?.selection?.feed.dispose();
      sessionRef.current = null;
    };
  }, [client, endSession, startSession]);

  const syncedBabyId = baby?.id;
  const local = user?.isLocal;
  useEffect(() => {
    if (!feed || !syncedBabyId) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") feed.schedule();
    };
    document.addEventListener("visibilitychange", onVisible);
    const remote = local ? null : client;
    const channel = remote?.channel(`baby-events:${syncedBabyId}`, { config: { private: true } });
    let active = true;
    if (channel && remote) {
      let started = performance.now();
      void remote.realtime.setAuth().then(() => {
        if (!active) return;
        channel.on("broadcast", { event: "events_changed" }, feed.schedule)
          .subscribe((status) => {
            if (!active) return;
            if (status === "SUBSCRIBED") {
              feed.schedule();
              try {
                performance.clearMeasures("supabase:realtime-subscribe");
                performance.measure("supabase:realtime-subscribe", { start: started });
              } catch { /* Timing is optional in older WebViews. */ }
            } else {
              started = performance.now();
            }
          });
      }).catch((error) => console.warn("공유 기록을 구독하지 못했습니다.", error));
      window.addEventListener("online", feed.schedule);
    } else {
      window.addEventListener("storage", onVisible);
    }
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("storage", onVisible);
      window.removeEventListener("online", feed.schedule);
      if (channel && remote) void remote.removeChannel(channel);
    };
  }, [client, feed, local, syncedBabyId]);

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
      }
    }
  }

  async function signIn(input: SignInInput) {
    if (!client) {
      setErrorMessage("로그인 서버 설정이 없어 로그인할 수 없습니다.");
      return;
    }

    setErrorMessage(null);

    const { error } = await client.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (error) {
      setErrorMessage(error.message);
    }
  }

  async function useLocalPreview() {
    startSession(localUser);
  }

  async function signOut() {
    const session = sessionRef.current;
    if (!session) return;
    if (client && !session.user.isLocal) {
      const { error } = await client.auth.signOut();
      if (error) {
        if (sessionRef.current === session) setErrorMessage(error.message);
        return;
      }
    }
    if (sessionRef.current === session) await endSession();
  }

  async function deleteAccount() {
    const session = sessionRef.current;
    if (!session) return;
    setErrorMessage(null);
    try {
      if (client && !session.user.isLocal) {
        await deleteSupabaseAccount(client);
        saveSelection(session.user.id, null);
        if (sessionRef.current === session) {
          const cleanup = endSession();
          await client.auth.signOut().catch(() => undefined);
          await cleanup;
        }
      } else {
        await deleteLocalAccount();
        if (sessionRef.current === session) await endSession();
      }
    } catch (error) {
      if (sessionRef.current === session) {
        setErrorMessage(error instanceof Error ? error.message : "회원 탈퇴를 처리하지 못했습니다.");
      }
    }
  }

  async function addBaby(operation: () => Promise<BabyProfile>, message: string) {
    const session = sessionRef.current;
    if (!session) return;
    const selection = session.selection;
    setErrorMessage(null);
    try {
      const added = await operation();
      if (sessionRef.current !== session) return;
      session.babies = [...session.babies.filter((item) => item.id !== added.id), added];
      setBabies(session.babies);
      if (session.selection !== selection) return;
      session.listRequest++;
      if (!session.user.isLocal) saveSelection(session.user.id, added.id);
      await selectAuthorizedBaby(session, added);
    } catch (error) {
      if (sessionRef.current === session) setErrorMessage(error instanceof Error ? error.message : message);
    }
  }

  async function createBaby(input: CreateBabyInput) {
    if (!user) return;
    await addBaby(() => client && !user.isLocal
      ? createSupabaseBaby(client, user.id, input)
      : createLocalBaby(input), "아기 정보를 저장하지 못했습니다.");
  }

  async function joinBaby(input: JoinBabyInput) {
    if (!user) return;
    await addBaby(() => client && !user.isLocal
      ? joinSupabaseBaby(client, user.id, input)
      : joinLocalBaby(input), "아기 코드를 등록하지 못했습니다.");
  }

  async function updateBaby(input: UpdateBabyInput) {
    const session = sessionRef.current;
    if (!session || session.selection?.babyId !== input.id) return;
    setErrorMessage(null);
    try {
      const updated = client && !session.user.isLocal
        ? await updateSupabaseBaby(client, input)
        : await updateLocalBaby(input);
      if (sessionRef.current !== session) return;
      session.babies = session.babies.map((item) => item.id === updated.id ? updated : item);
      setBabies(session.babies);
      if (session.selection?.babyId === updated.id) setBaby(updated);
    } catch (error) {
      if (sessionRef.current === session) setErrorMessage(error instanceof Error ? error.message : "아기 정보를 수정하지 못했습니다.");
    }
  }

  async function selectBaby(babyId: string) {
    const session = sessionRef.current;
    const selected = session?.babies.find((item) => item.id === babyId);
    if (!session || !selected || session.selection?.babyId === babyId) return;
    clearSelection(session);
    setIsLoading(true);
    if (!session.user.isLocal) {
      // A previously listed membership may have been revoked while another baby was selected.
      await loadBabies(session, babyId);
      return;
    }
    const request = ++session.listRequest;
    try {
      await setSelectedLocalBabyId(babyId);
      if (sessionRef.current === session && session.listRequest === request) await selectAuthorizedBaby(session, selected);
    } catch (error) {
      if (sessionRef.current === session && session.listRequest === request) {
        setErrorMessage(error instanceof Error ? error.message : "아기 데이터를 불러오지 못했습니다.");
        setIsLoading(false);
      }
    }
  }

  function commitMutation(target: EventFeed, update: SetStateAction<BabyEvent[]>) {
    if (sessionRef.current?.selection?.feed !== target) return;
    target.mutated();
    setEvents(update);
  }

  async function addEvent(input: CreateEventInput): Promise<BabyEvent[]> {
    if (!user || !baby || !feed || sessionRef.current?.selection?.feed !== feed || input.babyId !== baby.id) {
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

      commitMutation(feed, (current) => mergeEvents(current, created));
      return created;
    } catch (error) {
      const message = error instanceof Error ? error.message : "기록을 저장하지 못했습니다.";
      if (sessionRef.current?.selection?.feed === feed) setErrorMessage(message);
      throw error instanceof Error ? error : new Error(message);
    }
  }

  async function updateEvent(input: UpdateEventInput): Promise<BabyEvent[]> {
    if (!user || !baby || !feed || sessionRef.current?.selection?.feed !== feed || input.babyId !== baby.id) {
      throw new Error("기록을 수정할 사용자 또는 아기 정보가 없습니다.");
    }

    setErrorMessage(null);

    try {
      const sleepSegments = splitSleepInputByLocalMidnight(removeEventId(input));

      if (sleepSegments.length > 1) {
        const [firstSegment, ...remainingSegments] = sleepSegments;
        const updatedInput: UpdateEventInput = { ...firstSegment, id: input.id, expectedSleepStart: input.expectedSleepStart };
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

        commitMutation(feed, (current) => mergeEvents(current, [updated, ...created]));
        return [updated, ...created];
      }

      const updated =
        client && !user.isLocal
          ? await updateSupabaseEvent(client, input)
          : await updateLocalEvent(input);

      commitMutation(feed, (current) =>
        sortDescending(current.map((event) => (event.id === updated.id ? updated : event))),
      );
      return [updated];
    } catch (error) {
      const message = error instanceof Error ? error.message : "기록을 수정하지 못했습니다.";
      if (sessionRef.current?.selection?.feed === feed) setErrorMessage(message);
      throw error instanceof Error ? error : new Error(message);
    }
  }

  async function deleteEvent(eventId: string): Promise<void> {
    if (!user || !feed || sessionRef.current?.selection?.feed !== feed) {
      throw new Error("기록을 삭제할 사용자 정보가 없습니다.");
    }

    setErrorMessage(null);

    try {
      if (client && !user.isLocal) {
        await deleteSupabaseEvent(client, eventId);
      } else {
        await deleteLocalEvent(eventId);
      }

      commitMutation(feed, (current) => current.filter((event) => event.id !== eventId));
    } catch (error) {
      const message = error instanceof Error ? error.message : "기록을 삭제하지 못했습니다.";
      if (sessionRef.current?.selection?.feed === feed) setErrorMessage(message);
      throw error instanceof Error ? error : new Error(message);
    }
  }

  async function refreshData() {
    const session = sessionRef.current;
    if (session) await loadBabies(session);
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
