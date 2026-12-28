import { useEffect, useState } from "react";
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

export function useRacerPageData(racerId, validId) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // 一部だけ落ちたときの取り直し。今の画面は消さず、取れたら差し替える（別の選手に移った後の返りは捨てる）
  const retry = () =>
    getRacerPageData(racerId, { partial: true }).then(
      (result) => setData((current) => (current === data ? result : current)),
      (err) => console.error("選手ページの取り直しのエラー:", errorMessageOf(err)),
    );
  useEffect(() => {
    let cancelled = false;
    // プロフィールが届いた時点で名前と成績を出し、最新の出走・ニュースは後から足す。片方が遅いだけで本文が
    // 出なかった（検索ロボットの遅い取得、2026-12-28）。pending の間は noindex を付けない
    const options = {
      partial: true,
      onProfile: (profile) => {
        if (cancelled) return;
        setData({ ...NOT_FOUND_PAGE_DATA, profile, pending: true });
        setLoading(false);
      },
    };
    // 失敗したら1回だけ取り直す。Googlebot の描画で取得が落ちると、全選手が同じ「失敗の画面」になり
    // 1ページの重複として扱われた（Search Console の URL 検査 10/25、/racer/4760 に76件）
    const load = validId
      ? getRacerPageData(racerId, options).catch(() => getRacerPageData(racerId, options))
      : Promise.resolve(NOT_FOUND_PAGE_DATA);
    load
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("選手ページの取得エラー:", errorMessageOf(err));
        setError(errorMessageOf(err));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [racerId, validId]);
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
export function useRacerPeriodStats(racerId, validId) {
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
  const periodRows =
    periodStats?.racerId === racerId ? periodStats.rows : null;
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
