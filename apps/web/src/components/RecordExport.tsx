import { useState } from "react";
import { buildRecordsCsv, shareRecordsCsv } from "../features/exports/recordsCsv";
import { listLocalEvents, listLocalGrowthRecords } from "@infant-time/core/localRepository";
import { listSupabaseEvents, listSupabaseGrowthRecords } from "@infant-time/supabase/supabaseRepository";
import { getSupabaseClient } from "@infant-time/supabase/client";
import type { AppUser, BabyProfile } from "@infant-time/shared/types";

export function RecordExport({ baby, user }: { baby: BabyProfile; user: AppUser }) {
  const [csv, setCsv] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function prepareExport() {
    setIsBusy(true);
    setMessage(null);
    try {
      const client = getSupabaseClient();
      const [events, growth] = client && !user.isLocal
        ? await Promise.all([listSupabaseEvents(client, baby.id), listSupabaseGrowthRecords(client, baby.id)])
        : [await listLocalEvents(baby.id), listLocalGrowthRecords(baby.id)];
      if (!events.length && !growth.length) {
        setMessage("내보낼 기록이 없어요.");
        return;
      }
      setCsv(buildRecordsCsv(baby.name, events, growth));
    } catch {
      setMessage("기록을 불러오지 못했어요. 다시 시도해 주세요.");
    } finally {
      setIsBusy(false);
    }
  }

  async function saveExport() {
    if (csv === null) return;
    setIsBusy(true);
    setMessage(null);
    try {
      await shareRecordsCsv(csv);
      setCsv(null);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setMessage("CSV 파일을 저장하거나 공유하지 못했어요.");
      }
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <section className="panel record-export-panel" aria-label="기록 내보내기">
      <div className="section-heading compact-heading"><h2>기록 내보내기</h2></div>
      <p className="empty-copy">선택한 아기의 돌봄과 성장 기록을 CSV 파일로 저장하거나 공유할 수 있어요.</p>
      {message ? <p className="empty-copy" role="status">{message}</p> : null}
      {csv === null ? (
        <button className="ghost-button full-width" type="button" disabled={isBusy} onClick={() => void prepareExport()}>
          {isBusy ? "기록 준비 중…" : "CSV 준비하기"}
        </button>
      ) : (
        <>
          <p className="empty-copy" role="status">CSV 파일이 준비됐어요.</p>
          <div className="record-export-actions">
            <button className="ghost-button" type="button" disabled={isBusy} onClick={() => { setCsv(null); setMessage(null); }}>
              취소
            </button>
            <button className="primary-button" type="button" disabled={isBusy} onClick={() => void saveExport()}>
              CSV 저장·공유
            </button>
          </div>
        </>
      )}
    </section>
  );
}
