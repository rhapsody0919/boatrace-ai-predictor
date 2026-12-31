/**
 * 出走表の取り直し（段4）のレースの札（race_labels）と距離（race_distance_m）の純関数（DB・取得先に接続しない）。
 * 設計: docs/design/past-data-backfill/weather-racelist-backfill.md。今は shadow の V0（過去のページと保存の値の比べ）だけで使う。
 * 札は「進入固定」と「安定板使用」を別の列として数える（安定板使用は当日に直前情報から足されうる）。
 */
import * as cheerio from "cheerio";
import { v0Verdicts } from "../beforeinfoBackfill/plan.js";

export const LABEL_COLUMNS = Object.freeze(["進入固定", "安定板使用"]);
export const DISTANCE_COLUMN = "race_distance_m";

/**
 * 線は目安。札の n は「保存かページのどちらかに札があるレース」の数で、0件の不一致なら不一致率の95%上限は約 3/n（150 なら約2%）。
 * from は保存済みの札のあるレースを全部比べる始まり（進入固定が最初に保存された 2026-05-07。10月以降だけでは数が足りないおそれ）
 */
export const LABEL_V0_POLICY = Object.freeze({
  from: "2026-05-07",
  to: "2026-12-30",
  minLabelRaces: 150,
  minDistanceRaces: 300,
  passRate: 0.99,
  maxMismatches: 20,
});

/** ページの札と距離。札の枠が1つでないか、枠の中の要素を読み切れないときは labels を null（「札なし」にしない） */
export function readRaceFields(html, meta) {
  const box = cheerio.load(html)(".title16_titleLabels__add2020");
  const readable = box.length === 1 && box.children().length === meta.labels.length;
  return { labels: readable ? meta.labels.map((l) => l.text) : null, distanceM: meta.distanceM ?? null };
}

const kindOfLabel = (stored, now) => (stored ? (now ? "match" : "lost") : now ? "mismatch" : "bothNull");
const kindOfDistance = (stored, now) => {
  if (stored == null) return now == null ? "bothNull" : "filled";
  if (now == null) return "lost";
  return Number(stored) === now ? "match" : "mismatch";
};

/** 1レースを数えに足す。stored は race_conditions の行（無い・札が NULL の列は比べない） */
export function tallyRaceFields(acc, raceId, stored, page, p = LABEL_V0_POLICY) {
  const cols = { ...(acc.cols ?? {}) };
  const mismatches = [...(acc.mismatches ?? [])];
  const add = (col, kind, was, now) => {
    const c = { match: 0, mismatch: 0, filled: 0, lost: 0, bothNull: 0, skip: 0, ...(cols[col] ?? {}) };
    cols[col] = { ...c, [kind]: c[kind] + 1 };
    if ((kind === "mismatch" || kind === "lost") && mismatches.length < p.maxMismatches) mismatches.push({ col, raceId, stored: was, now });
  };
  const labelsStored = stored?.race_labels ?? null;
  if (labelsStored && page.labels) {
    for (const col of LABEL_COLUMNS) {
      const [was, now] = [labelsStored.includes(col), page.labels.includes(col)];
      add(col, kindOfLabel(was, now), was, now);
    }
  }
  const distance = stored?.race_distance_m ?? null;
  add(DISTANCE_COLUMN, kindOfDistance(distance, page.distanceM), distance, page.distanceM);
  return { races: (acc.races ?? 0) + 1, unreadable: (acc.unreadable ?? 0) + (page.labels ? 0 : 1), cols, mismatches };
}

/** 列ごとの合否（件数が線に届くまで pass は null） */
export function raceFieldVerdicts(cols = {}, p = LABEL_V0_POLICY) {
  const of = (col, minBoats) => (cols[col] ? v0Verdicts({ [col]: cols[col] }, { minBoats, passRate: p.passRate })[col] : { n: 0, rate: null, pass: null });
  return Object.fromEntries([...LABEL_COLUMNS.map((c) => [c, of(c, p.minLabelRaces)]), [DISTANCE_COLUMN, of(DISTANCE_COLUMN, p.minDistanceRaces)]]);
}
