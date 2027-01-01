/**
 * 展示後の予想のカードが使う取得（展示の進入・オリジナル展示・今節の前の走の展示タイム順位）。直前情報は useOuterAlertLive が読んだ物を使う。
 * 失敗は「まだ無い」にせず status: "error"（前の走の順位だけは「−」にして展示タイムを出す）。カードを描く時だけ呼ぶ（旗が切れていればカードごと無い）。
 */
import { useEffect, useState } from "react";
import { getMeetExhibitionRunsOfRace } from "../services/meetQueries.js";
import { getRaceOriginalExhibition } from "../services/raceQueries4.js";
import { getRaceMotorMaintenanceBreakdown } from "../services/motorQueries6.js";
import { dropExhibitionCardCache } from "../services/predictionQueries6.js";
import { meetRanksOf } from "../pure/exhibitionStoryInput.js";

const BOATS = [1, 2, 3, 4, 5, 6];
const NO_RANKS = BOATS.map(() => []);
// 前の走の順位をこれより待たせる時は、順位を「−」のまま先に出す（目安、根拠なし）
const RANKS_WAIT_MS = 5000;

/** 艇番の順の、今節の前の走の展示タイム順位 */
async function fetchPrevRanks(raceId, players) {
  const own = BOATS.map((boat) => players.find((x) => x.number === boat));
  const { runs, timeRows } = await getMeetExhibitionRunsOfRace(own, raceId);
  return runs.map((list) => meetRanksOf(list, timeRows));
}

/** 順位だけの失敗では展示タイムを止めない */
async function fetchRanksOrNone(raceId, players) {
  try {
    return await fetchPrevRanks(raceId, players);
  } catch (error) {
    console.error("前の走の展示タイム順位を読み込めませんでした:", error);
    return NO_RANKS;
  }
}

/** lateRanks は、順位が待ち時間に間に合わなかった時の続き */
async function fetchCardData(raceId, players, started) {
  // 今節の走は、展示の行がある時だけ読む（展示の前は表を出さない）
  const ranks = started ? fetchRanksOrNone(raceId, players) : Promise.resolve(NO_RANKS);
  const inTime = Promise.race([ranks, new Promise((resolve) => setTimeout(resolve, RANKS_WAIT_MS, null))]);
  const [maintenance, original, prevRanks] = await Promise.all([
    getRaceMotorMaintenanceBreakdown(raceId),
    getRaceOriginalExhibition(raceId),
    inTime,
  ]);
  const data = { started, entryRows: maintenance.rows, original, prevRanks: prevRanks ?? NO_RANKS };
  return { data, lateRanks: prevRanks ? null : ranks };
}

/** arrived は展示後の行が届いたか。届いた時と読み直しの時に控えを捨てて読み直す */
export function useExhibitionCardData(raceId, players, arrived, basics) {
  const started = Boolean(basics?.some((r) => r.time != null));
  const [state, setState] = useState({ status: "loading" });
  const [retries, setRetries] = useState(0);
  // players は描き直しのたびに別の配列になるので、選手の並びで取り直す
  const key = players.map((p) => `${p.number}:${p.racerId}:${p.motorNumber}`).join(",");
  useEffect(() => {
    let alive = true;
    // 展示が始まった時も、展示の前の控え（進入・まわり足が空）を捨てる
    if (arrived || started || retries > 0) dropExhibitionCardCache(raceId);
    fetchCardData(raceId, players, started)
      .then(({ data, lateRanks }) => {
        if (!alive) return;
        setState({ raceId, status: "ok", basics, ...data });
        lateRanks?.then((prevRanks) => alive && setState((prev) => ({ ...prev, prevRanks })));
      })
      .catch((error) => {
        console.error("展示の値を読み込めませんでした:", error);
        if (alive) setState({ raceId, status: "error" });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raceId, key, arrived, retries, started]);
  const reload = () => {
    setState({ status: "loading" });
    setRetries((n) => n + 1);
  };
  if (state.raceId !== raceId) return { status: "loading" };
  // 展示が始まった直後は、読み終えるまで展示の前の控え（basics も前の物）を返し、1回で差し替える
  const pending = state.status === "ok" && started && !state.started;
  return { ...state, basics: pending ? state.basics : basics, pending, reload };
}
