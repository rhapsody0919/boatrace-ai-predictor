import { useEffect, useState } from "react";
import { entrantRowsOf } from "../utils/raceEntrants";
import { getRaceFrontTakingByRacer } from "../services/racerQueries6.js";
import { getRaceRookieStarts } from "../services/racerQueries9.js";
import { raceDateOf, rookieBadgeOf, rookieCandidateIds } from "../pure/raceRookie.js";

/**
 * レース詳細の出走6艇（RaceEntrantsSummary）の札（イン屋・新人）の取得。RaceEntrantsSummary.jsx から移した
 * （ページが札の取得の終わりを待てるように。Fast refresh のため部品のファイルから hook を出さない）
 */

// 札の対象の選手と、その前付けの件数（母数の走・前付けの走）。DB 側で数えた前付けの件数（getRaceFrontTakingByRacer、6選手で1回）を使い、このレースより前の走で判定する。
// 結果は「raceId:racerId」→ 件数の表で持ち、別のレースの値を混ぜない。取得に失敗したら札なし（欄そのものは崩さない）
function useInyaRacerIds(rows, raceId) {
  const [found, setFound] = useState(() => new Map());
  const [doneKey, setDoneKey] = useState(null);
  const racerKey = rows.map((r) => r.racerId ?? "").join(",");
  const needs = Boolean(raceId) && racerKey.split(",").some(Boolean);
  useEffect(() => {
    const racerIds = racerKey.split(",").filter(Boolean);
    if (!raceId || racerIds.length === 0) return undefined;
    let cancelled = false;
    getRaceFrontTakingByRacer(racerIds, raceId)
      .then((byRacer) => {
        if (cancelled) return;
        const inya = racerIds.filter((racerId) => byRacer[racerId]?.isInya);
        if (inya.length === 0) return;
        setFound(
          (prev) =>
            new Map([
              ...prev,
              ...inya.map((racerId) => [
                `${raceId}:${racerId}`,
                { runs: byRacer[racerId].runs, taken: byRacer[racerId].taken },
              ]),
            ]),
        );
      })
      .catch((err) => {
        console.error("前付けの傾向の取得エラー:", err?.message);
      })
      .finally(() => {
        if (!cancelled) setDoneKey(`${raceId}|${racerKey}`);
      });
    return () => {
      cancelled = true;
    };
  }, [racerKey, raceId]);
  return { found, settled: !needs || doneKey === `${raceId}|${racerKey}` };
}

// 新人の札（docs/design/race-rookie-badge/spec.md、オーナー承認 2026-12-08）の対象の選手と、レースの日の前日までの出走の数。
// 登録番号 5070 以上の選手だけを読む（新人のいないレースは要求0回）。結果は「raceId:racerId」→ 札の中身で持ち、
// 別のレースの値を混ぜない。取得に失敗したら札なし（欄そのものは崩さない。イン屋の札と同じ）
function useRookieBadges(rows, raceId) {
  const [found, setFound] = useState(() => new Map());
  const [doneKey, setDoneKey] = useState(null);
  const racerKey = rows.map((r) => r.racerId ?? "").join(",");
  const needs =
    Boolean(raceDateOf(raceId)) && rookieCandidateIds(racerKey.split(","), raceDateOf(raceId)).length > 0;
  useEffect(() => {
    const raceDate = raceDateOf(raceId);
    const ids = rookieCandidateIds(racerKey.split(","), raceDate);
    if (!raceDate || ids.length === 0) return undefined;
    let cancelled = false;
    getRaceRookieStarts(ids, raceDate)
      .then((byRacer) => {
        if (cancelled) return;
        const badges = ids
          .map((id) => [id, byRacer[id] && rookieBadgeOf({ raceDate, ...byRacer[id] })])
          .filter(([, badge]) => badge);
        if (badges.length === 0) return;
        setFound((prev) => new Map([...prev, ...badges.map(([id, badge]) => [`${raceId}:${id}`, badge])]));
      })
      .catch((err) => {
        console.error("新人の札の走数の取得エラー:", err?.message);
      })
      .finally(() => {
        if (!cancelled) setDoneKey(`${raceId}|${racerKey}`);
      });
    return () => {
      cancelled = true;
    };
  }, [racerKey, raceId]);
  return { found, settled: !needs || doneKey === `${raceId}|${racerKey}` };
}

// 札の取得を待つ上限（ms）。目安（根拠なし）。越えたら札なしで出し、遅れて届いた札はそのとき足す
const BADGE_WAIT_MS = 1500;

function useWaitExpired(raceId) {
  const [expiredFor, setExpiredFor] = useState(null);
  useEffect(() => {
    const timer = setTimeout(() => setExpiredFor(raceId), BADGE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [raceId]);
  return expiredFor === raceId;
}

/**
 * 出走6艇の札（イン屋・新人）。ページ（RaceDetailView）が呼び、settled になるまで出走6艇とタブを描かずに読み込みの画面を保つ。
 * 札は別の取得で後から届くので、先に描くと 375px で欄が 88px → 最大 264px に伸び、下のタブと中身を押し下げた
 * （GSC のモバイルの CLS 不良、2026-12-09 に本番で 0.06〜0.14 を測った）。取得に失敗しても settled（札なしで出す）
 */
export function useEntrantBadges(players, raceId) {
  const rows = entrantRowsOf(players);
  const inya = useInyaRacerIds(rows, raceId);
  const rookie = useRookieBadges(rows, raceId);
  const expired = useWaitExpired(raceId);
  return {
    inyaIds: inya.found,
    rookies: rookie.found,
    settled: (inya.settled && rookie.settled) || expired,
  };
}
