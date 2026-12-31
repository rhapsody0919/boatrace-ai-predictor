import { useEffect, useState } from "react";
import {
  abandonRaceEntryOfficialRatesBreakdown,
  getRaceEntryOfficialRatesBreakdown,
} from "../services/raceQueries.js";
import { setFlyingRowsFailed, useFlyingRowsRetryCount } from "./flyingRowsStore.js";

// 返事がこれだけ来なければ、失敗と同じに扱う（印を出し、AI 用コピーは欠けていると書いて押せるようにする）。
// この読み自体に時間の上限は無いので、結果つきコピーの待つ上限（AiCopyButton）と同じ 20 秒にした（目安、根拠なし）。
// 後から返事が来れば、そのまま値を出す
const FLYING_WAIT_MS = 20000;

/**
 * 出走表の今期F・L数（艇番 → {f_count, l_count, ...}）の Map。
 * ST考察カード（枠別情報タブ）とデータ出走表（BOA-638）が同じ取得を使うためのフック。
 * 基本情報タブが同じキーを先に取るため、実質キャッシュヒットで追加クエリは増えない（T5-3）。
 * 取得中・取得失敗は null（失敗は flyingRowsStore の useFlyingRowsFailed で分かる）
 */
export function useRaceEntryFlyingRows(raceId) {
  const retried = useFlyingRowsRetryCount();
  const [result, setResult] = useState({ raceId: null, rows: null });

  useEffect(() => {
    if (!raceId) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      // 再読み込みが、この返事待ちを使い回さないようにする
      abandonRaceEntryOfficialRatesBreakdown(raceId);
      setFlyingRowsFailed(raceId, true);
    }, FLYING_WAIT_MS);
    getRaceEntryOfficialRatesBreakdown(raceId)
      .then((rows) => {
        clearTimeout(timer);
        if (cancelled) return;
        setResult({ raceId, rows: new Map((rows ?? []).map((r) => [r.boat_number, r])) });
        setFlyingRowsFailed(raceId, false);
      })
      .catch((err) => {
        console.error("F数取得エラー:", err?.message ?? String(err));
        clearTimeout(timer);
        if (cancelled) return;
        setResult({ raceId, rows: null });
        setFlyingRowsFailed(raceId, true);
      });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [raceId, retried]);

  // 前のレースの結果を別のレースに持ち越さない
  return result.raceId === raceId ? result.rows : null;
}
