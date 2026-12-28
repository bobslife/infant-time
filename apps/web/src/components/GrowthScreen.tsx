import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AdBanner } from "./ads/AdBanner";
import { listLocalGrowthRecords, writeLocalGrowthRecords } from "@infant-time/core/localRepository";
import { getSupabaseClient } from "@infant-time/supabase/client";
import {
  createSupabaseGrowthRecord,
  deleteSupabaseGrowthRecord,
  listSupabaseGrowthRecords,
  updateSupabaseGrowthRecord,
} from "@infant-time/supabase/supabaseRepository";
import { toLocalDateTimeInputValue } from "@infant-time/core/time";
import { AppUser, BabyProfile, CreateGrowthRecordInput, GrowthRecord } from "@infant-time/shared/types";

interface GrowthScreenProps {
  suspendAds?: boolean;
  baby: BabyProfile;
  user: AppUser;
}

function todayDate() {
  return toLocalDateTimeInputValue().slice(0, 10);
}

function sortGrowthRecords(records: GrowthRecord[]): GrowthRecord[] {
  return [...records].sort(
    (left, right) => new Date(left.measuredAt).getTime() - new Date(right.measuredAt).getTime(),
  );
}

const measures = [
  { key: "weightKg", label: "몸무게", unit: "kg" },
  { key: "heightCm", label: "키", unit: "cm" },
  { key: "headCm", label: "머리둘레", unit: "cm" },
] as const;

function GrowthTrend({ records }: { records: GrowthRecord[] }) {
  const [metric, setMetric] = useState<string>();
  const [pointId, setPointId] = useState<string>();
  const series = useMemo(() => measures.map(measure => ({
    ...measure,
    values: records.flatMap(record => {
      const value = record[measure.key];
      return value == null ? [] : [{ id: record.id, date: record.measuredAt.slice(0, 10), value }];
    }),
  })), [records]);
  const active = series.find(item => item.key === metric) ??
    series.find(item => item.values.length >= 2) ?? series.find(item => item.values.length) ?? series[0];
  const { values, unit, label } = active;
  const points = useMemo(() => {
    if (!values.length) return [];
    const low = Math.min(...values.map(item => item.value));
    const high = Math.max(...values.map(item => item.value));
    const first = Date.parse(values[0].date);
    const span = Date.parse(values[values.length - 1].date) - first;
    return values.map((item, index) => ({
      ...item,
      x: 4 + 292 * (span ? (Date.parse(item.date) - first) / span : index / Math.max(1, values.length - 1)),
      y: high === low ? 60 : 105 - 90 * (item.value - low) / (high - low),
    }));
  }, [values]);
  const index = points.findIndex(point => point.id === pointId);
  const selected = index === -1 ? points.length - 1 : index;
  const point = points[selected];
  return (
    <>
      <div className="growth-latest-grid" role="group" aria-label="성장 그래프 항목">
        {series.map(item => {
          const last = item.values.at(-1);
          const previous = item.values.at(-2);
          const delta = last && previous ? Number((last.value - previous.value).toFixed(1)) : null;
          return (
            <button type="button" key={item.key} aria-pressed={active === item}
              onClick={() => { setMetric(item.key); setPointId(undefined); }}>
              <span>{item.label}</span>
              <strong>{last ? `${last.value}${item.unit}` : "—"}</strong>
              <small>{delta === null ? last ? "첫 기록" : "기록 없음" :
                delta === 0 ? "변동 없음" : `${delta > 0 ? "+" : ""}${delta}${item.unit}`}</small>
            </button>
          );
        })}
      </div>
      {point && points.length > 1 ? (
        <div className="growth-trend">
          <div className="growth-point">
            <button type="button" aria-label="이전 측정" disabled={!selected} onClick={() => setPointId(points[selected - 1].id)}>‹</button>
            <output>{point.date} · {label} {point.value}{unit}</output>
            <button type="button" aria-label="다음 측정" disabled={selected === points.length - 1} onClick={() => setPointId(points[selected + 1].id)}>›</button>
          </div>
          <svg viewBox="0 0 300 120" role="img" aria-label={`${label} 변화, 첫 측정 ${points[0].value}${unit}, 최근 ${values.at(-1)?.value}${unit}`}
            onClick={event => {
              const rect = event.currentTarget.getBoundingClientRect();
              const x = (event.clientX - rect.left) * 300 / rect.width;
              setPointId(points.reduce((near, next) => Math.abs(next.x - x) < Math.abs(near.x - x) ? next : near).id);
            }}>
            <polyline fill="none" stroke="#367cf5" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round"
              points={points.map(p => `${p.x},${p.y}`).join(" ")} />
            {points.length <= 30 && points.map(p => <circle key={p.id} cx={p.x} cy={p.y} r="2.7" fill="#367cf5" />)}
            <circle cx={point.x} cy={point.y} r="5" fill="white" stroke="#236de0" strokeWidth="3" />
          </svg>
          <div className="growth-axis"><span>{points[0].date}</span><span>{values.at(-1)?.date}</span></div>
        </div>
      ) : <p className="empty-copy">{label} 기록이 두 개 이상이면 변화를 볼 수 있어요.</p>}
    </>
  );
}

export function GrowthScreen({ baby, user, suspendAds }: GrowthScreenProps) {
  const [records, setRecords] = useState<GrowthRecord[]>([]);
  const [measuredAt, setMeasuredAt] = useState(todayDate());
  const [weightKg, setWeightKg] = useState("");
  const [heightCm, setHeightCm] = useState("");
  const [headCm, setHeadCm] = useState("");
  const [note, setNote] = useState("");
  const [isLoadingRecords, setIsLoadingRecords] = useState(true);
  const [isSavingRecord, setIsSavingRecord] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [editingRecord, setEditingRecord] = useState<GrowthRecord | null>(null);
  const [deleteRecordId, setDeleteRecordId] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let isCancelled = false;

    async function loadRecords() {
      setIsLoadingRecords(true);
      setErrorMessage(null);

      try {
        const client = getSupabaseClient();
        const nextRecords =
          client && !user.isLocal
            ? await listSupabaseGrowthRecords(client, baby.id)
            : listLocalGrowthRecords(baby.id);

        if (!isCancelled) {
          setRecords(sortGrowthRecords(nextRecords));
        }
      } catch (error) {
        if (!isCancelled) {
          setRecords([]);
          setErrorMessage(error instanceof Error ? error.message : "성장 기록을 불러오지 못했습니다.");
        }
      } finally {
        if (!isCancelled) {
          setIsLoadingRecords(false);
        }
      }
    }

    void loadRecords();
    setMeasuredAt(todayDate());
    setWeightKg("");
    setHeightCm("");
    setHeadCm("");
    setNote("");
    setEditingRecord(null);
    setDeleteRecordId(null);
    setFormError(null);
    setDeleteError(null);

    return () => {
      isCancelled = true;
    };
  }, [baby.id, user.isLocal]);

  function clearForm() {
    if (editingRecord) setMeasuredAt(todayDate());
    setEditingRecord(null);
    setWeightKg("");
    setHeightCm("");
    setHeadCm("");
    setNote("");
    setFormError(null);
  }

  function beginEdit(record: GrowthRecord) {
    setEditingRecord(record);
    setDeleteRecordId(null);
    setFormError(null);
    setMeasuredAt(record.measuredAt.slice(0, 10));
    setWeightKg(record.weightKg?.toString() ?? "");
    setHeightCm(record.heightCm?.toString() ?? "");
    setHeadCm(record.headCm?.toString() ?? "");
    setNote(record.note ?? "");
    formRef.current?.scrollIntoView({ block: "start" });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSavingRecord || isLoadingRecords) return;

    const input: CreateGrowthRecordInput = {
      babyId: baby.id,
      measuredAt: `${measuredAt}T00:00:00.000Z`,
      weightKg: weightKg ? Number(weightKg) : null,
      heightCm: heightCm ? Number(heightCm) : null,
      headCm: headCm ? Number(headCm) : null,
      note: note.trim() || null,
    };

    const measurements = [input.weightKg, input.heightCm, input.headCm].filter((value) => value !== null);
    if (measurements.length === 0) {
      setFormError("몸무게, 키, 머리둘레 중 하나 이상을 입력해 주세요.");
      return;
    }

    setIsSavingRecord(true);
    setFormError(null);
    try {
      const client = getSupabaseClient();
      const next =
        client && !user.isLocal
          ? editingRecord
            ? await updateSupabaseGrowthRecord(client, editingRecord.id, input)
            : await createSupabaseGrowthRecord(client, input)
          : {
              ...input,
              id: editingRecord?.id ?? crypto.randomUUID(),
              createdAt: editingRecord?.createdAt ?? new Date().toISOString(),
            };
      const nextRecords = sortGrowthRecords([...records.filter((record) => record.id !== next.id), next]);

      if (!client || user.isLocal) {
        writeLocalGrowthRecords(baby.id, nextRecords);
      }
      setRecords(nextRecords);
      clearForm();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "성장 기록을 저장하지 못했습니다.");
    } finally {
      setIsSavingRecord(false);
    }
  }

  async function handleDelete(record: GrowthRecord) {
    if (isSavingRecord) return;
    setIsSavingRecord(true);
    setDeleteError(null);
    try {
      const client = getSupabaseClient();
      const nextRecords = records.filter((item) => item.id !== record.id);
      if (client && !user.isLocal) {
        await deleteSupabaseGrowthRecord(client, baby.id, record.id);
      } else {
        writeLocalGrowthRecords(baby.id, nextRecords);
      }
      setRecords(nextRecords);
      if (editingRecord?.id === record.id) clearForm();
      setDeleteRecordId(null);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "성장 기록을 삭제하지 못했습니다.");
    } finally {
      setIsSavingRecord(false);
    }
  }

  return (
    <section className="screen-stack">
      <section className="panel growth-hero">
        <div>
          <p className="eyebrow">성장 기록</p>
          <h2>{baby.name} 성장 흐름</h2>
        </div>
        {errorMessage ? <p className="error-copy">{errorMessage}</p> : null}
        {isLoadingRecords ? <p className="empty-copy">성장 기록을 불러오는 중입니다.</p>
          : <GrowthTrend records={records} />}
      </section>
      <AdBanner placement="growth-bottom" suspended={suspendAds || Boolean(editingRecord || deleteRecordId || isSavingRecord)} />

      <section className="panel">
        <div className="section-heading compact-heading">
          <div>
            <h2>{editingRecord ? "성장 기록 수정" : "성장 기록 추가"}</h2>
          </div>
        </div>
        <form className="entry-form growth-entry-form" onSubmit={handleSubmit} ref={formRef}>
          <label className="field growth-date-field">
            <span>측정일</span>
            <input
              className="growth-date-input"
              required
              type="date"
              value={measuredAt}
              onChange={(event) => setMeasuredAt(event.target.value)}
            />
          </label>
          <div className="growth-input-grid">
            <label className="field">
              <span>몸무게 kg</span>
              <input type="number" inputMode="decimal" step="0.1" min="0.1" max="999.9" value={weightKg} onChange={(event) => setWeightKg(event.target.value)} />
            </label>
            <label className="field">
              <span>키 cm</span>
              <input type="number" inputMode="decimal" step="0.1" min="0.1" max="999.9" value={heightCm} onChange={(event) => setHeightCm(event.target.value)} />
            </label>
            <label className="field">
              <span>머리둘레 cm</span>
              <input type="number" inputMode="decimal" step="0.1" min="0.1" max="999.9" value={headCm} onChange={(event) => setHeadCm(event.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>메모</span>
            <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="선택 입력" />
          </label>
          {formError ? <p className="error-copy" role="alert">{formError}</p> : null}
          <div className="growth-record-actions">
            {editingRecord ? <button className="ghost-button" type="button" disabled={isSavingRecord} onClick={clearForm}>수정 취소</button> : null}
            <button className="primary-button" type="submit" disabled={isSavingRecord || isLoadingRecords}>
              {isSavingRecord ? "처리 중" : editingRecord ? "수정 저장" : "성장 기록 저장"}
            </button>
          </div>
        </form>
      </section>
      {records.length > 0 ? (
        <section className="panel growth-history" aria-label="성장 기록 목록">
          <div className="section-heading compact-heading"><h2>성장 기록 목록</h2></div>
          <ul className="growth-record-list">
            {[...records].reverse().map((record) => (
              <li key={record.id}>
                <time dateTime={record.measuredAt.slice(0, 10)}>{record.measuredAt.slice(0, 10)}</time>
                <p>{[
                  record.weightKg != null ? `몸무게 ${record.weightKg}kg` : null,
                  record.heightCm != null ? `키 ${record.heightCm}cm` : null,
                  record.headCm != null ? `머리둘레 ${record.headCm}cm` : null,
                ].filter(Boolean).join(" · ") || "측정값 없음"}</p>
                {record.note ? <small>{record.note}</small> : null}
                {deleteRecordId === record.id ? (
                  <>
                    <p role="status">이 성장 기록을 삭제할까요?</p>
                    {deleteError ? <p className="error-copy" role="alert">{deleteError}</p> : null}
                    <div className="growth-record-actions">
                      <button className="ghost-button" type="button" disabled={isSavingRecord} onClick={() => setDeleteRecordId(null)}>취소</button>
                      <button className="danger-button" type="button" disabled={isSavingRecord} onClick={() => void handleDelete(record)}>삭제 확인</button>
                    </div>
                  </>
                ) : (
                  <div className="growth-record-actions">
                    <button className="ghost-button" type="button" disabled={isSavingRecord} onClick={() => beginEdit(record)}>수정</button>
                    <button className="danger-button" type="button" disabled={isSavingRecord} onClick={() => { setDeleteError(null); setDeleteRecordId(record.id); }}>삭제</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
