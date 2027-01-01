/**
 * 展示後の予想のカードが使う取得（展示の進入・オリジナル展示・今節の前の走の展示タイム順位）。直前情報は useOuterAlertLive が読んだ物を使う。
 * 3つは別々に待ち、1つの失敗・遅れで展示タイムを止めない。失敗は「まだ無い」にせず failed、返っていない物は late に名前を入れる。
 * 展示後の予想のカードを出さない間（enabled が false。旗が切れている時を含む）は読まない。
 */
import { useEffect, useState } from "react";
import { getMeetExhibitionRunsOfRace } from "../services/meetQueries.js";
import { getRaceOriginalExhibition } from "../services/raceQueries4.js";
import { getRaceMotorMaintenanceBreakdown } from "../services/motorQueries6.js";
import { dropExhibitionCardCache } from "../services/predictionQueries6.js";
import { meetRanksOf } from "../pure/exhibitionStoryInput.js";

const BOATS = [1, 2, 3, 4, 5, 6];
const NO_RANKS = BOATS.map(() => []);
// 展示の値を出すのをこれより待たせない（目安、根拠なし）
const READ_WAIT_MS = 5000;
const EMPTY = { entryRows: [], original: { kinds: [], byBoat: {} }, prevRanks: NO_RANKS };

/** 艇番の順の、今節の前の走の展示タイム順位 */
async function fetchPrevRanks(raceId, players) {
  const own = BOATS.map((boat) => players.find((x) => x.number === boat));
  const { runs, timeRows } = await getMeetExhibitionRunsOfRace(own, raceId);
  return runs.map((list) => meetRanksOf(list, timeRows));
}

const readsOf = (raceId, players, started) => ({
  entryRows: getRaceMotorMaintenanceBreakdown(raceId).then((got) => got.rows),
  original: getRaceOriginalExhibition(raceId),
  // 今節の走は、展示の行がある時だけ読む（展示の前は表を出さない）
  prevRanks: started ? fetchPrevRanks(raceId, players) : Promise.resolve(NO_RANKS),
});

const settle = (name, read) =>
  read.then(
    (value) => ({ name, value }),
    (error) => {
      console.error(`展示の値の一部（${name}）を読み込めませんでした:`, error);
      return { name, value: EMPTY[name], failed: true };
    },
  );

/** 返った1件を足す */
const withPart = (data, { name, value, failed }) => ({
  ...data,
  [name]: value,
  late: data.late.filter((n) => n !== name),
  failed: failed ? [...data.failed, name] : data.failed,
});

/** rest は、待ち時間に間に合わなかった読みの続き */
async function fetchCardData(raceId, players, started) {
  const reads = Object.entries(readsOf(raceId, players, started)).map(([name, read]) => [name, settle(name, read)]);
  const limit = new Promise((resolve) => setTimeout(resolve, READ_WAIT_MS, null));
  const firsts = await Promise.all(reads.map(([, read]) => Promise.race([read, limit])));
  const none = { ...EMPTY, late: reads.map(([name]) => name), failed: [] };
  return {
    data: firsts.filter(Boolean).reduce(withPart, none),
    rest: reads.filter((_, i) => !firsts[i]).map(([, read]) => read),
  };
}

// 直前情報が読めていない間は、3つとも読まない（「読んで空だった」ではなく、まだ）
const NOT_READ = Promise.resolve({ data: { ...EMPTY, late: [], failed: [] }, rest: [] });

/** arrived は展示後の行が届いたか。届いた時と読み直しの時に控えを捨てて読み直す */
export function useExhibitionCardData(raceId, players, arrived, basics, enabled) {
  const has = Boolean(basics);
  const started = Boolean(basics?.some((r) => r.time != null));
  const [state, setState] = useState({ status: "loading" });
  const [retries, setRetries] = useState(0);
  // players は描き直しのたびに別の配列になるので、選手の並びで取り直す
  const key = players.map((p) => `${p.number}:${p.racerId}:${p.motorNumber}`).join(",");
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    // 展示が始まった時も、展示の前の控え（進入・まわり足が空）を捨てる
    if (arrived || started || retries > 0) dropExhibitionCardCache(raceId);
    (has ? fetchCardData(raceId, players, started) : NOT_READ).then(({ data, rest }) => {
      if (!alive) return;
      setState({ raceId, status: "ok", basics, has, started, arrived, ...data });
      for (const read of rest) read.then((part) => alive && setState((prev) => withPart(prev, part)));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raceId, key, arrived, retries, has, started, enabled]);
  const reload = () => {
    // 表は残し、失敗していた項目はすぐ読み込み中にする
    setState((prev) => ({ ...prev, late: [...prev.late, ...prev.failed], failed: [] }));
    setRetries((n) => n + 1);
  };
  if (state.raceId !== raceId) return { status: "loading" };
  // 展示が始まった直後と、直前情報が読めるようになった直後は、読み終えるまで前の basics を返し、1回で差し替える。
  // hold は、展示の前の形（朝の見込み）も残すか。展示後の値をもう出していれば戻さない
  const pending = (has && !state.has) || (started && !state.started);
  return { ...state, basics: pending ? state.basics : basics, hold: pending && !state.arrived, reload };
}
