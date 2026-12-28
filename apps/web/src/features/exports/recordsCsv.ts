import { Capacitor, registerPlugin } from "@capacitor/core";
import { getMealCombination } from "../meals/toppings";
import type { BabyEvent, EventType, GrowthRecord } from "@infant-time/shared/types";
import { toLocalDateTimeInputValue } from "@infant-time/core/time";

const csvColumns = {
  baby: "아기",
  kind: "기록 종류",
  start: "시작·측정 시각",
  end: "종료 시각",
  feedingMethod: "수유 방식",
  amountMl: "젖병 수유량(ml)",
  breastLeft: "왼쪽 모유(분)",
  breastRight: "오른쪽 모유(분)",
  diaper: "기저귀 종류",
  poopAmount: "대변 양",
  poopColor: "대변 색",
  medicine: "약 이름",
  dose: "복용량",
  nextDose: "다음 복용 시각",
  temperature: "체온(°C)",
  temperatureLocation: "체온 측정 위치",
  meal: "이유식 이름",
  mealStage: "이유식 단계",
  ingredients: "이유식 재료",
  mealAmount: "이유식 양(g)",
  mealReaction: "이유식 반응",
  weight: "몸무게(kg)",
  height: "키(cm)",
  head: "머리둘레(cm)",
  note: "메모",
};

const eventLabels: Record<EventType, string> = {
  feed: "수유",
  sleep: "수면",
  diaper: "기저귀",
  medicine: "약",
  temperature: "체온",
  meal: "이유식",
  memo: "메모",
  pee: "소변",
  poop: "대변",
  bath: "목욕",
  play: "놀이",
};

type CsvCell = string | number | null | undefined;
type CsvRow = Partial<Record<keyof typeof csvColumns, CsvCell>>;

function csvCell(value: CsvCell) {
  let cell = value == null ? "" : String(value);
  if (typeof value === "string" && /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/u.test(value)) {
    cell = "'" + cell;
  }
  return '"' + cell.replaceAll('"', '""') + '"';
}

export function buildRecordsCsv(babyName: string, events: BabyEvent[], growth: GrowthRecord[]) {
  const rows: CsvRow[] = events.map((event) => ({
    baby: babyName,
    kind: eventLabels[event.eventType] ?? event.eventType,
    start: event.occurredAt,
    end: event.endedAt,
    feedingMethod: event.eventType === "feed" ? (event.feedingMethod === "breast" ? "모유" : "분유") : null,
    amountMl: event.amountMl,
    breastLeft: event.breastLeftMinutes,
    breastRight: event.breastRightMinutes,
    diaper: event.diaperType,
    poopAmount: event.poopAmount,
    poopColor: event.poopColor,
    medicine: event.medicineName,
    dose: event.medicineDose,
    nextDose: event.medicineNextAt,
    temperature: event.temperatureC,
    temperatureLocation: event.temperatureLocation,
    meal: event.mealName,
    mealStage: event.mealStage,
    ingredients: getMealCombination(event.mealToppings ?? []),
    mealAmount: event.mealAmountG,
    mealReaction: event.mealReaction,
    note: event.note,
  }));

  for (const record of growth) {
    rows.push({
      baby: babyName,
      kind: "성장",
      start: record.measuredAt.slice(0, 10),
      weight: record.weightKg,
      height: record.heightCm,
      head: record.headCm,
      note: record.note,
    });
  }

  rows.sort((left, right) => Date.parse(String(right.start)) - Date.parse(String(left.start)));
  const keys = Object.keys(csvColumns) as Array<keyof typeof csvColumns>;
  const header = keys.map((key) => csvCell(csvColumns[key])).join(",");
  const lines = rows.map((row) => keys.map((key) => csvCell(row[key])).join(","));
  return "\uFEFF" + [header, ...lines].join("\r\n") + "\r\n";
}

const CsvShare = registerPlugin<{
  share(options: { fileName: string; content: string }): Promise<void>;
}>("CsvShare");

export async function shareRecordsCsv(content: string) {
  const date = toLocalDateTimeInputValue().slice(0, 10);
  const fileName = `infant-time-records-${date}.csv`;
  if (Capacitor.getPlatform() === "ios" && Capacitor.isPluginAvailable("CsvShare")) {
    await CsvShare.share({ fileName, content });
    return;
  }

  const file = new File([content], fileName, { type: "text/csv;charset=utf-8" });
  const shareData = { files: [file] };
  if (Capacitor.isNativePlatform() && navigator.canShare?.(shareData)) {
    await navigator.share(shareData);
    return;
  }

  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
