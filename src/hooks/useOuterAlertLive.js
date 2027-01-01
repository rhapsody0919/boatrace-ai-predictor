/**
 * AI予想タブの展示後の行（outer_alert_live、ADR-0117）。旗が切れていれば読まない。失敗は「まだ無い」にせず error。
 */
import { useEffect, useState } from "react";
import { dropExhibitionCardCache, getOuterAlertLive } from "../services/predictionQueries6.js";
import { getRaceExhibitionBasics } from "../services/raceQueries2.js";
import { isOuterAlertLiveEnabled } from "../config/featureFlags";
import { liveMergedRow } from "../pure/outerAlertLiveView.js";
import { getDeadlineDate } from "../utils/raceDeadlineStatus";
import { getTodayJST } from "../utils/dateUtils";

// 待ちの間の読み直しの間隔
const POLL_MS = 120_000;

/** 締切の後か（過去の日は時刻が分からなくても後） */
function isClosed(raceId, raceStartTime) {
  if (String(raceId).slice(0, 10) < getTodayJST()) return true;
  const deadline = getDeadlineDate(raceId, raceStartTime);
  return deadline != null && Date.now() >= deadline.getTime();
}

/** waiting の間だけ、タブに戻った時と2分おきに印を進める */
function useWaitTick(waiting) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!waiting) return undefined;
    const bump = () => document.visibilityState === "visible" && setTick((n) => n + 1);
    const timer = setInterval(bump, POLL_MS);
    document.addEventListener("visibilitychange", bump);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", bump);
    };
  }, [waiting]);
  return tick;
}

const NONE = new Set();
const absentOf = (basics) => new Set(basics.filter((r) => r.absent).map((r) => r.boat));

/** 旗が切れている間も、欠場の艇は直前情報から読む（締切の前に分かる）。表とアラートの両方がこの1回の値を使う */
function useAbsentWhenOff(raceId, enabled) {
  const [state, setState] = useState({});
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    getRaceExhibitionBasics(raceId)
      .then((basics) => alive && setState({ raceId, boats: absentOf(basics) }))
      .catch((error) => {
        console.error("欠場の情報を読み込めませんでした:", error);
        if (alive) setState({ raceId, boats: NONE, failed: true });
      });
    return () => {
      alive = false;
    };
  }, [raceId, enabled]);
  if (!enabled) return { boats: NONE, loading: false, failed: false };
  const own = state.raceId === raceId;
  return { boats: own ? state.boats : NONE, loading: !own, failed: own && Boolean(state.failed) };
}

/** 展示後の行があるのに控えの直前情報が展示の前（体重だけ）なら、控えを捨てて読み直す */
async function rereadStaleBasics(raceId, live, basics) {
  if (!live.value || basics.status !== "fulfilled" || basics.value.some((r) => r.time != null)) return basics;
  dropExhibitionCardCache(raceId);
  const [again] = await Promise.allSettled([getRaceExhibitionBasics(raceId)]);
  return again;
}

/**
 * 展示後の行と、直前情報（欠場の艇・展示の値）。直前情報はここで1回だけ読み、カードの表・アラート・見込みが同じ物を使う。
 * 片方の失敗でもう片方を捨てない: 欠場が読めていれば、展示後の行が読めなくても欠場の艇は外す
 */
async function fetchLive(raceId) {
  const [live, first] = await Promise.allSettled([getOuterAlertLive(raceId), getRaceExhibitionBasics(raceId)]);
  const basics = await rereadStaleBasics(raceId, live, first);
  if (live.status === "rejected") console.error("展示後の AI予想を読み込めませんでした:", live.reason);
  if (basics.status === "rejected") console.error("欠場の情報を読み込めませんでした:", basics.reason);
  const rows = basics.value ?? [];
  return {
    status: live.status === "rejected" || basics.status === "rejected" ? "error" : "ok",
    live: live.value ?? null,
    absent: absentOf(rows),
    absentFailed: basics.status === "rejected",
    basics: basics.value ?? null,
    started: rows.some((r) => r.time != null || r.st != null),
  };
}

/** 読み直しで直前情報だけ読めなかった時は、前に読めた欠場と展示の値を残す（欠場の艇が戻らないように） */
function keepBasics(prev, got) {
  if (got.basics || prev.raceId !== got.raceId || !prev.basics) return got;
  return { ...got, basics: prev.basics, absent: prev.absent, started: prev.started, absentFailed: false };
}

function useLiveFetch(raceId, raceStartTime) {
  const enabled = isOuterAlertLiveEnabled(raceId);
  const [state, setState] = useState({ status: enabled ? "loading" : "off" });
  const [retries, setRetries] = useState(0);
  // 別のレースの値を一瞬でも出さない
  const own = state.raceId === raceId ? state : { status: enabled ? "loading" : "off" };
  // 展示後の行が先に届いた時は、展示の値が入るまで読み直す
  const tick = useWaitTick(own.status === "ok" && !(own.live && own.started) && !own.closed);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    // 読み直しは直前情報も取り直す
    if (tick > 0 || retries > 0) dropExhibitionCardCache(raceId);
    fetchLive(raceId).then((got) => alive && setState((prev) => keepBasics(prev, { raceId, retries, ...got, closed: isClosed(raceId, raceStartTime) })));
    return () => {
      alive = false;
    };
  }, [enabled, raceId, raceStartTime, tick, retries]);
  // busy は、押してからその読みが返るまで
  const busy = own.retries !== undefined && own.retries !== retries;
  return { ...own, retry: { run: () => setRetries((n) => n + 1), busy } };
}

/** 読み込み中の高さを決める状態: 展示の前・展示後の値がある・計算待ち */
const stageOf = (started, applied) => (!started ? "pre" : applied ? "after" : "wait");

/**
 * @returns {{ basics: object[]|null, absentFailed: boolean, closed: boolean, loading: boolean, row: object|null, applied: boolean, status: "off"|"loading"|"error"|"after"|"waiting"|"none", live: object|null, absent: Set<number>, stage: string, retry: { run: () => void, busy: boolean } }}
 *   row は表に使う行（展示後の値が使えれば差し替えた朝の行）。欠場の艇がある時は展示後の値を使わない
 */
export function useOuterAlertLive({ raceId, raceStartTime, morning, result }) {
  const state = useLiveFetch(raceId, raceStartTime);
  // 朝の値を先に出して後から差し替えると数字が動くので、呼び手は loading の間は何も出さない
  const closed = Boolean(state.closed || result?.finished);
  const off = useAbsentWhenOff(raceId, state.status === "off");
  const absent = state.absent ?? off.boats;
  const loading = state.status === "loading" || off.loading;
  const rest = { closed, loading, basics: state.basics ?? null, absentFailed: Boolean(state.absentFailed || off.failed), row: morning, applied: false, live: null, absent, retry: state.retry };
  if (state.status !== "ok" || !morning) return { ...rest, status: state.status, stage: "wait" };
  const live = absent.size > 0 ? null : state.live;
  const { row, applied } = liveMergedRow(morning, live);
  const status = applied ? "after" : closed ? "none" : "waiting";
  return { ...rest, row, applied, status, live, stage: stageOf(state.started, applied) };
}
