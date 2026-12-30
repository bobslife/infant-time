import { SupabaseClient, User } from "@supabase/supabase-js";
import {
  AppUser,
  BabyEvent,
  BabyProfile,
  CreateBabyInput,
  CreateEventInput,
  CreateGrowthRecordInput,
  GrowthRecord,
  JoinBabyInput,
  UpdateBabyInput,
  UpdateEventInput,
} from "@infant-time/shared/types";

interface BabyRow {
  id: string;
  owner_id: string;
  name: string;
  birth_date: string;
  gender: BabyProfile["gender"];
  invite_code: string;
  created_at: string;
}

interface EventRow {
  id: string;
  user_id: string;
  baby_id: string;
  event_type: BabyEvent["eventType"];
  occurred_at: string;
  ended_at: string | null;
  amount_ml: number | null;
  feeding_method?: BabyEvent["feedingMethod"];
  breast_left_minutes?: number | null;
  breast_right_minutes?: number | null;
  diaper_type: BabyEvent["diaperType"];
  poop_amount: BabyEvent["poopAmount"];
  poop_color: BabyEvent["poopColor"];
  medicine_name: string | null;
  medicine_dose: string | null;
  medicine_next_at: string | null;
  temperature_c: number | null;
  temperature_location: BabyEvent["temperatureLocation"];
  meal_stage?: BabyEvent["mealStage"];
  meal_toppings?: string[];
  meal_name: string | null;
  meal_amount_g: number | null;
  meal_reaction: BabyEvent["mealReaction"];
  note: string | null;
  created_at: string;
}

interface BabyMemberRow {
  baby_id: string;
}

interface GrowthRecordRow {
  id: string;
  baby_id: string;
  measured_at: string;
  weight_kg: number | null;
  height_cm: number | null;
  head_cm: number | null;
  note: string | null;
  created_at: string;
}

export function mapSupabaseUser(user: User): AppUser {
  const metadataName =
    typeof user.user_metadata.name === "string"
      ? user.user_metadata.name
      : typeof user.user_metadata.full_name === "string"
        ? user.user_metadata.full_name
        : null;

  return {
    id: user.id,
    name: metadataName,
    email: user.email ?? null,
    isLocal: false,
  };
}

function mapBaby(row: BabyRow): BabyProfile {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    birthDate: row.birth_date,
    gender: row.gender ?? "girl",
    inviteCode: row.invite_code,
    createdAt: row.created_at,
  };
}

function generateInviteCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 8 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join(
    "",
  );
}

function mapEvent(row: EventRow): BabyEvent {
  return {
    id: row.id,
    userId: row.user_id,
    babyId: row.baby_id,
    eventType: row.event_type,
    occurredAt: row.occurred_at,
    endedAt: row.ended_at,
    amountMl: row.amount_ml,
    feedingMethod: row.feeding_method ?? "bottle",
    breastLeftMinutes: row.breast_left_minutes ?? null,
    breastRightMinutes: row.breast_right_minutes ?? null,
    diaperType: row.diaper_type,
    poopAmount: row.poop_amount,
    poopColor: row.poop_color,
    medicineName: row.medicine_name,
    medicineDose: row.medicine_dose,
    medicineNextAt: row.medicine_next_at,
    temperatureC: row.temperature_c,
    temperatureLocation: row.temperature_location,
    mealStage: row.meal_stage ?? null,
    mealToppings: row.meal_toppings ?? [],
    mealName: row.meal_name,
    mealAmountG: row.meal_amount_g,
    mealReaction: row.meal_reaction,
    note: row.note ?? undefined,
    createdAt: row.created_at,
  };
}

function mapGrowthRecord(row: GrowthRecordRow): GrowthRecord {
  return {
    id: row.id,
    babyId: row.baby_id,
    measuredAt: row.measured_at,
    weightKg: row.weight_kg,
    heightCm: row.height_cm,
    headCm: row.head_cm,
    note: row.note,
    createdAt: row.created_at,
  };
}

const eventSelectColumns =
  "id, user_id, baby_id, event_type, occurred_at, ended_at, amount_ml, feeding_method, breast_left_minutes, breast_right_minutes, diaper_type, poop_amount, poop_color, medicine_name, medicine_dose, medicine_next_at, temperature_c, temperature_location, meal_name, meal_amount_g, meal_reaction, meal_stage, meal_toppings, note, created_at";
const legacyEventSelectColumns =
  "id, user_id, baby_id, event_type, occurred_at, ended_at, amount_ml, diaper_type, poop_amount, poop_color, medicine_name, medicine_dose, medicine_next_at, temperature_c, temperature_location, meal_name, meal_amount_g, meal_reaction, meal_stage, meal_toppings, note, created_at";
const growthRecordSelectColumns =
  "id, baby_id, measured_at, weight_kg, height_cm, head_cm, note, created_at";

export async function ensureProfile(client: SupabaseClient, user: AppUser) {
  const { error } = await client.from("profiles").upsert({
    id: user.id,
    name: user.name ?? user.email?.split("@")[0] ?? "",
    email: user.email,
  });

  if (error) {
    throw error;
  }
}

export async function listSupabaseBabies(
  client: SupabaseClient,
  userId: string,
): Promise<BabyProfile[]> {
  const [{ data: owned, error: ownedError }, { data: memberships, error: membershipError }] =
    await Promise.all([
      client.from("babies")
        .select("id, owner_id, name, birth_date, gender, invite_code, created_at")
        .eq("owner_id", userId)
        .order("created_at", { ascending: true })
        .returns<BabyRow[]>(),
      client.from("baby_members")
        .select("baby_id")
        .eq("user_id", userId)
        .returns<BabyMemberRow[]>(),
    ]);

  if (ownedError) {
    throw ownedError;
  }

  if (membershipError) {
    throw membershipError;
  }

  const ownedIds = new Set(owned.map((row) => row.id));
  const memberBabyIds = memberships
    .map((membership) => membership.baby_id)
    .filter((babyId) => !ownedIds.has(babyId));

  if (memberBabyIds.length === 0) {
    return owned.map(mapBaby);
  }

  const { data: joined, error: joinedError } = await client
    .from("babies")
    .select("id, owner_id, name, birth_date, gender, invite_code, created_at")
    .in("id", memberBabyIds)
    .order("created_at", { ascending: true })
    .returns<BabyRow[]>();

  if (joinedError) {
    throw joinedError;
  }

  return [...owned, ...joined].map(mapBaby);
}

export async function createSupabaseBaby(
  client: SupabaseClient,
  userId: string,
  input: CreateBabyInput,
): Promise<BabyProfile> {
  const { data, error } = await client
    .from("babies")
    .insert({
      owner_id: userId,
      name: input.name,
      birth_date: input.birthDate,
      gender: input.gender ?? "girl",
      invite_code: generateInviteCode(),
    })
    .select("id, owner_id, name, birth_date, gender, invite_code, created_at")
    .single<BabyRow>();

  if (error) {
    throw error;
  }

  return mapBaby(data);
}

export async function updateSupabaseBaby(
  client: SupabaseClient,
  input: UpdateBabyInput,
): Promise<BabyProfile> {
  const { data, error } = await client
    .from("babies")
    .update({
      name: input.name,
      birth_date: input.birthDate,
      gender: input.gender,
    })
    .eq("id", input.id)
    .select("id, owner_id, name, birth_date, gender, invite_code, created_at")
    .single<BabyRow>();

  if (error) {
    throw error;
  }

  return mapBaby(data);
}

export async function joinSupabaseBaby(
  client: SupabaseClient,
  userId: string,
  input: JoinBabyInput,
): Promise<BabyProfile> {
  const { data, error } = await client.rpc("join_baby_by_invite_code", {
    target_invite_code: input.inviteCode.trim().toUpperCase(),
    target_user_id: userId,
  }).single<BabyRow>();

  if (error) {
    throw error;
  }

  return mapBaby(data);
}

const recordPageSize = 500;

async function readBabyRecordPages<Row extends { id: string }>(
  client: SupabaseClient,
  table: "events" | "growth_records",
  babyId: string,
  columns: string,
  dateColumn: keyof Row & string,
) {
  const rows = new Map<string, Row>();
  let cursor: Row | undefined;
  do {
    let query = client
      .from(table)
      .select(columns, cursor ? undefined : { count: "exact" })
      .eq("baby_id", babyId)
      .order(dateColumn, { ascending: false })
      .order("id", { ascending: false })
      .limit(recordPageSize);

    if (cursor) {
      const date = String(cursor[dateColumn]);
      query = query.or(
        `${dateColumn}.lt.${date},and(${dateColumn}.eq.${date},id.lt.${cursor.id})`,
      );
    }

    const { data, error, count } = await query.returns<Row[]>();
    if (error) return { data: null, error };

    for (const row of data) {
      if (!rows.has(row.id)) rows.set(row.id, row);
    }
    if (!cursor && count === data.length) break;
    cursor = data.at(-1);
  } while (cursor);

  return { data: Array.from(rows.values()), error: null };
}

// The widget needs today's totals, overnight sleep and the latest care anchors.
// Reading an entire account history can exceed the App Intent execution time.
export async function listWidgetEvents(client: SupabaseClient, babyId: string): Promise<BabyEvent[]> {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const query = () => client.from("events").select(eventSelectColumns).eq("baby_id", babyId)
    .order("occurred_at", { ascending: false }).order("id", { ascending: false });
  const groups = await Promise.all([
    query().gte("occurred_at", midnight.toISOString()),
    query().eq("event_type", "sleep").is("ended_at", null).limit(2),
    query().eq("event_type", "sleep").not("ended_at", "is", null).limit(1),
    query().eq("event_type", "feed").limit(1),
    query().eq("event_type", "meal").limit(1),
    query().in("event_type", ["diaper", "pee", "poop"]).limit(1),
  ]);
  const events = new Map<string, BabyEvent>();
  for (const { data, error } of groups) {
    if (error) throw error;
    for (const row of data) events.set(row.id, mapEvent(row));
  }
  return [...events.values()].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
}

export async function listSupabaseEvents(
  client: SupabaseClient,
  babyId: string,
): Promise<BabyEvent[]> {
  const { data, error } = await readBabyRecordPages<EventRow>(client, "events", babyId, eventSelectColumns, "occurred_at");
  if (!error) {
    return data.map(mapEvent);
  }

  const isMissingBreastfeedingColumn =
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /feeding_method|breast_left_minutes|breast_right_minutes/i.test(error.message);

  if (!isMissingBreastfeedingColumn) {
    throw error;
  }

  const { data: legacyData, error: legacyError } =
    await readBabyRecordPages<EventRow>(client, "events", babyId, legacyEventSelectColumns, "occurred_at");

  if (legacyError) {
    throw legacyError;
  }

  return legacyData.map(mapEvent);
}

export type EventSnapshot = {
  events: BabyEvent[];
  versions: Record<string, string>;
};

type EventDelta = {
  changed: EventRow[];
  deleted: string[];
  versions: Record<string, string>;
};

function fractionalSeconds(timestamp: string) {
  // Preserve PostgreSQL's microseconds when two events share a JS millisecond.
  return (timestamp.match(/\.(\d+)/)?.[1] ?? "").padEnd(6, "0");
}

export async function syncSupabaseEvents(
  client: SupabaseClient,
  babyId: string,
  previous?: EventSnapshot,
): Promise<EventSnapshot | null> {
  // An unversioned page read cannot be merged with a later delta: an event
  // deleted between those requests would never appear among the deleted IDs.
  const base = previous &&
    Object.keys(previous.versions).length === previous.events.length &&
    previous.events.every((event) => event.babyId === babyId && typeof previous.versions[event.id] === "string")
    ? previous : undefined;
  const { data, error } = await client.rpc("sync_baby_events", {
    p_baby_id: babyId,
    p_known: base?.versions ?? {},
  });

  if (error) {
    if (error.code !== "PGRST202") throw error;
    const events = await listSupabaseEvents(client, babyId);
    if (events.length === 0) {
      const baby = await client.from("babies").select("id").eq("id", babyId).maybeSingle();
      if (baby.error) throw baby.error;
      if (!baby.data) return null;
    }
    return { events, versions: {} };
  }

  const delta: EventDelta | null = data;
  if (delta === null) return null;
  if (base && !delta.changed.length && !delta.deleted.length) return base;

  const events = new Map(base?.events.map((event) => [event.id, event]));
  const versions = { ...base?.versions, ...delta.versions };
  for (const id of delta.deleted) {
    events.delete(id);
    delete versions[id];
  }
  for (const row of delta.changed) events.set(row.id, mapEvent(row));
  return {
    events: [...events.values()].sort((a, b) => {
      const byTime = Date.parse(b.occurredAt) - Date.parse(a.occurredAt);
      if (byTime) return byTime;
      return fractionalSeconds(b.occurredAt).localeCompare(fractionalSeconds(a.occurredAt)) ||
        b.id.localeCompare(a.id);
    }),
    versions,
  };
}

export async function createSupabaseEvent(
  client: SupabaseClient,
  userId: string,
  input: CreateEventInput,
): Promise<BabyEvent> {
  const { data, error } = await client
    .from("events")
    .insert({
      user_id: userId,
      baby_id: input.babyId,
      event_type: input.eventType,
      occurred_at: new Date(input.occurredAt).toISOString(),
      ended_at: input.endedAt ? new Date(input.endedAt).toISOString() : null,
      amount_ml: input.amountMl ?? null,
      feeding_method: input.eventType === "feed" ? input.feedingMethod ?? "bottle" : "bottle",
      breast_left_minutes: input.breastLeftMinutes ?? null,
      breast_right_minutes: input.breastRightMinutes ?? null,
      diaper_type: input.diaperType ?? null,
      poop_amount: input.poopAmount ?? null,
      poop_color: input.poopColor ?? null,
      medicine_name: input.medicineName || null,
      medicine_dose: input.medicineDose || null,
      medicine_next_at: input.medicineNextAt ? new Date(input.medicineNextAt).toISOString() : null,
      temperature_c: input.temperatureC ?? null,
      temperature_location: input.temperatureLocation ?? null,
      meal_stage: input.eventType === "meal" ? input.mealStage ?? null : null,
      meal_toppings: input.eventType === "meal" ? input.mealToppings ?? [] : [],
      meal_name: input.mealName || null,
      meal_amount_g: input.mealAmountG ?? null,
      meal_reaction: input.mealReaction ?? null,
      note: input.note || null,
    })
    .select(eventSelectColumns)
    .single<EventRow>();

  if (error) {
    throw error;
  }

  return mapEvent(data);
}

export async function updateSupabaseEvent(
  client: SupabaseClient,
  input: UpdateEventInput,
): Promise<BabyEvent> {
  let query = client
    .from("events")
    .update({
      event_type: input.eventType,
      occurred_at: new Date(input.occurredAt).toISOString(),
      ended_at: input.endedAt ? new Date(input.endedAt).toISOString() : null,
      amount_ml: input.amountMl ?? null,
      feeding_method: input.eventType === "feed" ? input.feedingMethod ?? "bottle" : "bottle",
      breast_left_minutes: input.breastLeftMinutes ?? null,
      breast_right_minutes: input.breastRightMinutes ?? null,
      diaper_type: input.diaperType ?? null,
      poop_amount: input.poopAmount ?? null,
      poop_color: input.poopColor ?? null,
      medicine_name: input.medicineName || null,
      medicine_dose: input.medicineDose || null,
      medicine_next_at: input.medicineNextAt ? new Date(input.medicineNextAt).toISOString() : null,
      temperature_c: input.temperatureC ?? null,
      temperature_location: input.temperatureLocation ?? null,
      meal_stage: input.eventType === "meal" ? input.mealStage ?? null : null,
      meal_toppings: input.eventType === "meal" ? input.mealToppings ?? [] : [],
      meal_name: input.mealName || null,
      meal_amount_g: input.mealAmountG ?? null,
      meal_reaction: input.mealReaction ?? null,
      note: input.note || null,
    })
    .eq("id", input.id);
  if (input.expectedSleepStart) {
    query = query.eq("baby_id", input.babyId).eq("event_type", "sleep")
      .is("ended_at", null).eq("occurred_at", input.expectedSleepStart);
  }
  const { data, error } = await query.select(eventSelectColumns).single<EventRow>();
  if (input.expectedSleepStart && error?.code === "PGRST116") {
    throw new Error("수면 상태가 바뀌었어요. 기록 화면을 다시 열어 주세요.");
  }

  if (error) {
    throw error;
  }

  if (!data) throw new Error("기록이 변경됐어요. 새로고침 후 다시 확인해 주세요.");
  return mapEvent(data);
}

export async function deleteSupabaseEvent(
  client: SupabaseClient,
  eventId: string,
): Promise<void> {
  const { error } = await client.from("events").delete().eq("id", eventId);

  if (error) {
    throw error;
  }
}

export async function listSupabaseGrowthRecords(
  client: SupabaseClient,
  babyId: string,
): Promise<GrowthRecord[]> {
  const { data, error } =
    await readBabyRecordPages<GrowthRecordRow>(client, "growth_records", babyId, growthRecordSelectColumns, "measured_at");

  if (error) {
    throw error;
  }

  return data.reverse().map(mapGrowthRecord);
}

export async function createSupabaseGrowthRecord(
  client: SupabaseClient,
  input: CreateGrowthRecordInput,
): Promise<GrowthRecord> {
  const { data, error } = await client
    .from("growth_records")
    .insert({
      baby_id: input.babyId,
      ...growthMeasurementValues(input),
    })
    .select(growthRecordSelectColumns)
    .single<GrowthRecordRow>();

  if (error) {
    throw error;
  }

  return mapGrowthRecord(data);
}

function growthMeasurementValues(input: CreateGrowthRecordInput) {
  return {
    measured_at: new Date(input.measuredAt).toISOString(),
    weight_kg: input.weightKg ?? null,
    height_cm: input.heightCm ?? null,
    head_cm: input.headCm ?? null,
    note: input.note || null,
  };
}

export async function updateSupabaseGrowthRecord(
  client: SupabaseClient,
  id: string,
  input: CreateGrowthRecordInput,
): Promise<GrowthRecord> {
  const { data, error } = await client
    .from("growth_records")
    .update(growthMeasurementValues(input))
    .eq("id", id)
    .eq("baby_id", input.babyId)
    .select(growthRecordSelectColumns)
    .single<GrowthRecordRow>();

  if (error) throw error;
  return mapGrowthRecord(data);
}

export async function deleteSupabaseGrowthRecord(client: SupabaseClient, babyId: string, id: string) {
  const { error } = await client
    .from("growth_records")
    .delete()
    .eq("id", id)
    .eq("baby_id", babyId)
    .select("id")
    .single();

  if (error) throw error;
}

export async function deleteSupabaseAccount(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc("delete_current_user_account");

  if (error) {
    throw error;
  }
}
