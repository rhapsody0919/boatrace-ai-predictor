/**
 * 会場ページの「AI の1着の見込み」の、1日分の取得。同じ日の取得は1ページの12レースで1回だけ。
 * 一覧を出す前に読み終える（useAiPicksReady）: カードの中の欄を後から出すと全部のカードの高さが変わり、
 * 次のレースの位置まで自動で移った画面では CLS が 0.9 になった（2026-12-28）。
 */
import { useEffect, useState } from "react";
import { getAiPicksDay } from "../services/predictionQueries5.js";
import { listPicks } from "../pure/todayAiPicks.js";

const CACHE_MS = 5 * 60 * 1000;
// これを超えたら見込みを待たずに一覧を出す（見込みの取得が固まっても一覧は見せる。目安・根拠なし）
const MAX_WAIT_MS = 5000;

// 5分で捨てる（取得に失敗した分はすぐ捨てて次で取り直す）
const dayCache = new Map();

export function loadAiPicksDay(date) {
  const hit = dayCache.get(date);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;
  const entry = { at: Date.now(), byRace: null };
  entry.promise = getAiPicksDay(date).then((day) => {
    entry.byRace = new Map(listPicks(day).map((it) => [it.race_id, it]));
    return entry.byRace;
  });
  dayCache.set(date, entry);
  entry.promise.catch(() => dayCache.delete(date));
  return entry.promise;
}

/** 読み終えた分。まだなら null */
export const peekAiPicksDay = (date) => dayCache.get(date)?.byRace ?? null;

/** その日の取得が終わった（失敗を含む。失敗は各レースの欄が出す）か、待つ上限を超えたら true */
export function useAiPicksReady(date, enabled) {
  const [settled, setSettled] = useState(() => (peekAiPicksDay(date) ? date : null));
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    const done = () => alive && setSettled(date);
    const timer = setTimeout(done, MAX_WAIT_MS);
    loadAiPicksDay(date).then(done, (error) => {
      console.error("AI の1着の見込みを読み込めませんでした:", error);
      done();
    });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [date, enabled]);
  return !enabled || settled === date;
}
