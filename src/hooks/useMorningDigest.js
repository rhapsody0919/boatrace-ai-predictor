import { useEffect, useState } from "react";
import { getMorningDigest } from "../services/scheduleQueries.js";
import { NIGASHI_LIST_COURSE } from "../utils/digestMetrics";

/**
 * 朝のダイジェスト（morning_digest_days / rows の2表、ADR-0070）を日付ごとに引く。/today と /my の今日のボードの部品が共有する。
 * 取得結果・失敗を「どの日付・何回目の試行のものか」とセットで持ち、loading はそこから導出する
 * （effect 内で同期的に setState してリセットするとカスケードレンダリングになる）。失敗は「データなし」にしない。
 * getMorningDigest は withCache が同じ鍵をまとめるので、部品が3つ並んでも取得は1回。
 * @param {string} date YYYY-MM-DD
 * @returns {{digest: object|null, hasFailed: boolean, loading: boolean, retry: () => void}}
 */
export function useMorningDigest(date) {
  const [loaded, setLoaded] = useState(null); // { key, data }
  const [failed, setFailed] = useState(null); // { key }
  const [reloadKey, setReloadKey] = useState(0);
  const requestKey = `${date}#${reloadKey}`;

  useEffect(() => {
    let cancelled = false;
    getMorningDigest(date)
      .then((result) => {
        if (!cancelled) setLoaded({ key: requestKey, data: result });
      })
      .catch((error) => {
        console.error("本日のデータ一覧の取得に失敗しました:", error);
        if (!cancelled) setFailed({ key: requestKey });
      });
    return () => {
      cancelled = true;
    };
  }, [date, requestKey]);

  const digest = loaded?.key === requestKey ? loaded.data : null;
  const hasFailed = failed?.key === requestKey;
  return { digest, hasFailed, loading: !digest && !hasFailed, retry: () => setReloadKey((k) => k + 1) };
}

/** 節ごとの行に分ける。逃がしは当日の2号艇を一覧に、3号艇は折りたたみの中（4〜6号艇は出さない。2026-10-15 オーナー承認） */
export function deriveDigestView(digest) {
  const sections = digest?.sections ?? {};
  const day = digest?.day ?? null;
  const featured = sections.featured?.[0] ?? null;
  const nigashiList = (sections.nigashi ?? []).filter((r) => r.course === NIGASHI_LIST_COURSE);
  const nigashiCourse3 = (sections.nigashi ?? []).filter((r) => r.course === NIGASHI_LIST_COURSE + 1);
  return { sections, day, featured, nigashiList, nigashiCourse3 };
}
