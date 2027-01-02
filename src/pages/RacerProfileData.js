import { useEffect, useMemo, useState } from "react";
import { summarizeFrontTaking } from "../utils/frontTaking";
import { getRacerScopedRaceStats } from "../services/racerQueries2.js";
import {
  getRacerPageData,
  getRacerStats,
  getRacerAllPeriodStats,
} from "../services/racerQueries5.js";
import { getRacerCurrentMotorStatus } from "../services/motorQueries7.js";
import { errorMessageOf } from "../utils/errorMessage.js";
import { NOT_FOUND_PAGE_DATA } from "./RacerProfileMeta.js";
import { getCourseWinRateBaseline } from "../services/venueQueries.js";
import { getDaysAgoJST } from "../pure/jstDate.js";
import { parseRacerSeed, RACER_SEED_ELEMENT_ID } from "../pure/racerSeed.js";
import { useHydrated } from "../hooks/useHydrated.js";

// サーバーが HTML に埋めた種（src/pure/racerSeed.js）。最初の描画の初期値にして、取得できたら差し替える
export function useRacerSeed(racerId) {
  // サーバーの描画には種の要素が無いので、hydrate の1回目も種を使わない（createRoot の画面では最初の描画から使う）
  const hydrated = useHydrated();
  const [text] = useState(() =>
    typeof document === "undefined" ? null : (document.getElementById(RACER_SEED_ELEMENT_ID)?.textContent ?? null),
  );
  // 置いたままだと、ほかの画面から戻ったときに古い値を初期値にする
  useEffect(() => {
    document.getElementById(RACER_SEED_ELEMENT_ID)?.remove();
  }, []);
  const seed = useMemo(() => parseRacerSeed(text, racerId), [text, racerId]);
  return hydrated ? seed : null;
}

const seedData = (seed) =>
  seed && { profile: seed.profile, grade: seed.grade, latestRaceDate: seed.latestRaceDate, news: [], pending: true };

// 最新の出走の取得が落ちたら、級と出走日は種の値を残す（失敗の表示は出したまま）
const keepSeed = (result, seed) =>
  seed && result.latestFailed ? { ...result, grade: seed.grade, latestRaceDate: seed.latestRaceDate } : result;

export function useRacerPageData(racerId, validId, seed = null) {
  // 取得の結果は選手の番号と一緒に持つ。移った先に前の選手の値や失敗の画面を残さない
  const [load, setLoad] = useState(null);
  const initial = useMemo(() => ({ racerId, data: seedData(seed), error: null }), [racerId, seed]);
  const current = load?.racerId === racerId ? load : initial;
  const { data, error } = current;
  const loading = !data && !error;
  // 一部だけ落ちたときの取り直し。今の画面は消さず、取れたら差し替える（別の選手に移った後の返りは捨てる）
  const retry = () =>
    getRacerPageData(racerId, { partial: true }).then(
      (result) =>
        setLoad((latest) => (latest === load ? { racerId, data: keepSeed(result, seed), error: null } : latest)),
      (err) => console.error("選手ページの取り直しのエラー:", errorMessageOf(err)),
    );
  useEffect(() => {
    let cancelled = false;
    const show = (next) => {
      if (!cancelled) setLoad({ racerId, data: null, error: null, ...next });
    };
    const fromSeed = seedData(seed);
    // プロフィールが届いた時点で名前と成績を出し、最新の出走・ニュースは後から足す。片方が遅いだけで本文が
    // 出なかった（検索ロボットの遅い取得、2026-12-28）。pending の間は noindex を付けない
    const options = {
      partial: true,
      onProfile: (profile) => show({ data: { ...(fromSeed ?? NOT_FOUND_PAGE_DATA), profile, pending: true } }),
    };
    // 失敗したら1回だけ取り直す。Googlebot の描画で取得が落ちると、全選手が同じ「失敗の画面」になり
    // 1ページの重複として扱われた（Search Console の URL 検査 10/25、/racer/4760 に76件）
    const request = validId
      ? getRacerPageData(racerId, options).catch(() => getRacerPageData(racerId, options))
      : Promise.resolve(NOT_FOUND_PAGE_DATA);
    request
      .then((result) => show({ data: keepSeed(result, seed) }))
      .catch((err) => {
        if (cancelled) return;
        console.error("選手ページの取得エラー:", errorMessageOf(err));
        // 種があれば画面全体の失敗にせず、本文を残して取り直せる形にする
        if (fromSeed) show({ data: { ...fromSeed, pending: false, newsFailed: true } });
        else show({ error: errorMessageOf(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [racerId, validId, seed]);
  // 判定の材料がそろっていない（全体・一部の失敗、最新の出走・ニュースの到着待ち）
  const incomplete = Boolean(error || data?.pending || data?.latestFailed || data?.newsFailed);
  return { data, loading, error, incomplete, retry };
}

// 成績・調子セクションはprofile/grade/newsとは別経路で取得し、
// タイトル・メタ情報の表示（SEO・E2E双方に影響）をブロックしないようにする
export function useRacerStats(racerId, validId) {
  const [load, setLoad] = useState(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const show = (stats) => {
      if (!cancelled) setLoad({ racerId, stats });
    };
    (validId ? getRacerStats(racerId, { onOthers: show }) : Promise.resolve(null)).then(show);
    return () => {
      cancelled = true;
    };
  }, [racerId, validId, retry]);
  const current = load?.racerId === racerId ? load : null;
  // 取り直しの間も今の表示は消さない（取れた分は withCache に残り、落ちた分だけ読み直す）
  const stats = current?.stats ? { ...current.stats, retry: () => setRetry((n) => n + 1) } : null;
  return { stats, statsLoading: !current };
}

export function useRacerMotor(racerId, validId) {
  const [motorLoad, setMotorLoad] = useState(null);
  useEffect(() => {
    // 取得結果を racerId と一緒に持ち、選手切替時は前選手の値を表示しない。
    let cancelled = false;
    (validId ? getRacerCurrentMotorStatus(racerId) : Promise.resolve(null))
      .then((result) => {
        if (cancelled) return;
        setMotorLoad({ racerId, state: result ? "done" : "empty", status: result });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("今節のモーター状況取得エラー:", err.message);
        setMotorLoad({ racerId, state: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [racerId, validId]);
  const motorState = motorLoad?.racerId === racerId ? motorLoad.state : "loading";
  const motorStatus = motorLoad?.racerId === racerId ? motorLoad.status : null;
  return { motorState, motorStatus };
}

// 公式の期別成績（GS00）。取得結果と失敗を racerId つきで持ち、別の選手の値を混ぜない
export function useRacerPeriodStats(racerId, validId, seed = null) {
  const [periodStats, setPeriodStats] = useState(null);
  const [periodStatsFailedId, setPeriodStatsFailedId] = useState(null);
  const [periodStatsRetry, setPeriodStatsRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    (validId ? getRacerAllPeriodStats(racerId) : Promise.resolve([]))
      .then((rows) => {
        if (cancelled) return;
        setPeriodStats({ racerId, rows });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("公式の期別成績の取得エラー:", err.message);
        setPeriodStatsFailedId(racerId);
      });
    return () => {
      cancelled = true;
    };
  }, [racerId, validId, periodStatsRetry]);
  // 取得できるまで（落ちた場合も）は種の行を出す
  const periodRows =
    periodStats?.racerId === racerId ? periodStats.rows : (seed?.periodRows ?? null);
  const periodFailed = periodStatsFailedId === racerId && !periodRows;
  const retryPeriod = () => {
    setPeriodStatsFailedId(null);
    setPeriodStatsRetry((n) => n + 1);
  };
  return { periodRows, periodFailed, retryPeriod };
}

// 全選手の同じコースの1着率（直近3期、RPC 199）。進入コース別成績（公式）の差に使う（意味づけ 2026-11-26）。
// 選手の表も直近3期を足すので窓がそろう。失敗は "error"（0% や「差なし」に化けさせない）
export function useCourseWinRateNational() {
  const [load, setLoad] = useState({ status: "loading", national: null });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    getCourseWinRateBaseline(getDaysAgoJST(0), null)
      .then((data) => {
        if (!cancelled) setLoad({ status: "ready", national: data.national });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("全選手のコース別1着率の取得エラー:", err.message);
        setLoad({ status: "error", national: null });
      });
    return () => {
      cancelled = true;
    };
  }, [retry]);
  const reload = () => {
    setLoad({ status: "loading", national: null });
    setRetry((n) => n + 1);
  };
  return { ...load, reload };
}

// 前付けの傾向（BOA-1422）。既存の getRacerScopedRaceStats（新しいクエリは無い）を racerId つきで持つ
export function useRacerFrontTaking(racerId, validId) {
  const [frontTakingLoad, setFrontTakingLoad] = useState(null);
  const [frontTakingRetry, setFrontTakingRetry] = useState(0);
  useEffect(() => {
    if (!validId) return undefined;
    let cancelled = false;
    getRacerScopedRaceStats(racerId)
      .then((records) => {
        if (cancelled) return;
        setFrontTakingLoad({ racerId, summary: summarizeFrontTaking(records) });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("前付けの傾向の取得エラー:", errorMessageOf(err));
        setFrontTakingLoad({ racerId, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [racerId, validId, frontTakingRetry]);
  const frontTaking =
    frontTakingLoad?.racerId === racerId && !frontTakingLoad.failed
      ? frontTakingLoad.summary
      : null;
  const frontTakingFailed =
    frontTakingLoad?.racerId === racerId && frontTakingLoad.failed === true;
  const retryFrontTaking = () => {
    setFrontTakingLoad(null);
    setFrontTakingRetry((n) => n + 1);
  };
  return { frontTaking, frontTakingFailed, retryFrontTaking };
}
