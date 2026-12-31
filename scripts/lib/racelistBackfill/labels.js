/**
 * 出走表の取り直し（段4）のレースの札（race_labels）と距離（race_distance_m）の純関数（DB・取得先に接続しない）。
 * 設計: docs/design/past-data-backfill/weather-racelist-backfill.md。shadow の V0（過去のページと保存の値の比べ）と、live の欠けの埋め方で使う。
 * 札は「進入固定」と「安定板使用」を別の列として数える（安定板使用は当日に直前情報から足されうる）。
 */
import * as cheerio from "cheerio";
import { v0Verdicts } from "../beforeinfoBackfill/plan.js";

export const LABEL_COLUMNS = Object.freeze(["進入固定", "安定板使用"]);
export const DISTANCE_COLUMN = "race_distance_m";
export const STABILIZER = "安定板使用";
/** 安定板の保存の側の欠け（締切60分前の出走表だけを読んでいた）。#5632 が本番に出たのは 12/28 11:48 で、12/28 は日ごと外す */
export const STABILIZER_GAP = Object.freeze({ from: "2026-09-21", to: "2026-12-28" });
/** 札なしの対照を取る期間（欠けの前と後） */
export const CONTROL_RANGES = Object.freeze([["2026-05-07", "2026-09-20"], ["2026-12-29", "2026-12-30"]]);

/**
 * 線は目安。札の n は「保存かページのどちらかに札があるレース」の数で、0件の不一致なら不一致率の95%上限は約 3/n（150 なら約2%）。
 * from は保存済みの札のあるレースを全部比べる始まり（進入固定が最初に保存された 2026-05-07。10月以降だけでは数が足りないおそれ）
 */
export const LABEL_V0_POLICY = Object.freeze({
  from: "2026-05-07",
  to: "2026-12-30",
  minLabelRaces: 150,
  minDistanceRaces: 300,
  minControlRaces: 300,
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

const stabilizerKind = (date, was, now) => {
  if (was) return now ? "match" : "lost";
  if (date >= STABILIZER_GAP.from && date <= STABILIZER_GAP.to) return now ? "gapPageOnly" : "gapBothNone";
  return now ? "extra" : "clean";
};

/** 食い違いの控えに1件足す（種類ごとに上限まで）。欠けの期間の物は風と波を添える */
function withStabilizerSample(s, kind, raceId, stored, p) {
  const list = s.samples?.[kind] ?? [];
  if (!["lost", "extra", "gapPageOnly"].includes(kind) || list.length >= p.maxMismatches) return s;
  const weather = kind === "gapPageOnly" ? { wind: stored.wind_speed ?? null, wave: stored.wave_height ?? null } : {};
  return { ...s, samples: { ...s.samples, [kind]: [...list, { raceId, ...weather }] } };
}

/** 1レースが1ずつ足す件数の名 */
function countedKeys(date, was, kind) {
  if (was) return [kind, `${kind}${date < STABILIZER_GAP.from ? "Before" : "After"}`];
  return date > STABILIZER_GAP.to ? [kind, "negDay"] : [kind];
}

/**
 * 安定板の期間ごとの件数（acc.stabilizer）に1レースを足す。食い違いの控え（samples）は種類ごとに持つ。
 * match・lost は欠けの前（Before）と 09-21 以降（After）にも分け、negDay は 12/29 以降の札なしの対照の数
 */
export function tallyStabilizer(acc, raceId, stored, page, p = LABEL_V0_POLICY) {
  if (!stored?.race_labels || !page.labels) return acc;
  const date = raceId.slice(0, 10);
  const was = stored.race_labels.includes(STABILIZER);
  const kind = stabilizerKind(date, was, page.labels.includes(STABILIZER));
  const s = acc.stabilizer ?? {};
  const next = { ...s, ...Object.fromEntries(countedKeys(date, was, kind).map((k) => [k, (s[k] ?? 0) + 1])) };
  return { ...acc, stabilizer: withStabilizerSample(next, kind, raceId, stored, p) };
}

/** 札なしの対照の1レース。安定板だけに数え、距離・進入固定の分母には入れない */
export function tallyControl(acc, raceId, stored, page) {
  return { ...tallyStabilizer(acc, raceId, stored, page), unreadable: (acc.unreadable ?? 0) + (page.labels ? 0 : 1) };
}

/** 対照のレース。rows は札の列が NULL でない行。12/29 以降は2つの札の無い全部、欠けの前は安定板のあった会場・日の札の無い物 */
export function controlRaceIds(rows) {
  const venueDay = (id) => id.slice(0, 13);
  const days = new Set(rows.filter((r) => r.race_labels.includes(STABILIZER) && r.race_id < STABILIZER_GAP.from).map((r) => venueDay(r.race_id)));
  const plain = (r) => !LABEL_COLUMNS.some((c) => r.race_labels.includes(c));
  return rows.filter((r) => plain(r) && (r.race_id.slice(0, 10) > STABILIZER_GAP.to || days.has(venueDay(r.race_id)))).map((r) => r.race_id);
}

/** 距離の 1800m 以外だけの内訳（10〜11月は約97%が1800mで、短い距離だけが外れても全体の線を通るため）と、距離の食い違いの控え */
function tallyShortDistance(acc, raceId, was, now, kind, p) {
  const d = acc.distance ?? {};
  const short = [was, now].some((m) => m != null && Number(m) !== 1800);
  const list = d.samples ?? [];
  const keep = (kind === "mismatch" || kind === "lost") && list.length < p.maxMismatches;
  return {
    short: short ? { ...d.short, [kind]: (d.short?.[kind] ?? 0) + 1 } : (d.short ?? {}),
    samples: keep ? [...list, { raceId, stored: was, now }] : list,
  };
}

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
  const distanceKind = kindOfDistance(distance, page.distanceM);
  add(DISTANCE_COLUMN, distanceKind, distance, page.distanceM);
  const short = tallyShortDistance(acc, raceId, distance, page.distanceM, distanceKind, p);
  const next = { ...acc, races: (acc.races ?? 0) + 1, unreadable: (acc.unreadable ?? 0) + (page.labels ? 0 : 1), cols, mismatches, distance: short };
  return tallyStabilizer(next, raceId, stored, page, p);
}

/** 列ごとの合否（件数が線に届くまで pass は null） */
export function raceFieldVerdicts(cols = {}, p = LABEL_V0_POLICY) {
  const of = (col, minBoats) => (cols[col] ? v0Verdicts({ [col]: cols[col] }, { minBoats, passRate: p.passRate })[col] : { n: 0, rate: null, pass: null });
  return Object.fromEntries([...LABEL_COLUMNS.map((c) => [c, of(c, p.minLabelRaces)]), [DISTANCE_COLUMN, of(DISTANCE_COLUMN, p.minDistanceRaces)]]);
}

/**
 * 安定板使用の合否（ADR-0101 の追記 2026-12-31。式は1度だけ変え、結果の後に動かさない）。
 * 欠けの外で札の無いレースのページに札があれば（extra）落ちる。保存の札がページに残る率は match/(match+lost)
 */
export function stabilizerVerdict(s, p = LABEL_V0_POLICY) {
  const { match = 0, lost = 0, extra = 0, negDay = 0 } = s ?? {};
  const n = match + lost;
  const rate = n ? match / n : null;
  const failed = extra > 0 || (n >= p.minLabelRaces && rate < p.passRate);
  const short = n < p.minLabelRaces || negDay < p.minControlRaces;
  return { n, rate, pass: failed ? false : short ? null : true, extra, negDay };
}

/** 報告に出す合否。安定板は新しい式と、前の式（抜き取りと札のあるレースの一致率）を並べる */
export function raceFieldReport(labels) {
  const old = raceFieldVerdicts(labels.cols);
  return { ...old, [STABILIZER]: stabilizerVerdict(labels.stabilizer), [`${STABILIZER}（前の式）`]: old[STABILIZER] };
}

/** 札・距離の V0 の合否。V0 が終わるまで合否なし。1つでも通らなければ live を始めない（job.js） */
export function raceFieldGate(v0) {
  const cols = [...LABEL_COLUMNS, DISTANCE_COLUMN];
  const done = v0?.phase === "done";
  const verdicts = raceFieldVerdicts(done ? v0.labels?.cols : {});
  verdicts[STABILIZER] = stabilizerVerdict(done ? v0.labels?.stabilizer : null);
  return { failed: cols.filter((c) => verdicts[c].pass === false), pending: cols.filter((c) => verdicts[c].pass == null) };
}

const sameLabels = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

/** race_conditions の NULL に書く値（values）、ページから読めず埋まらない列（missing）、今ある値とページが違う列（differs） */
export function conditionFill(stored, page) {
  const out = { values: {}, missing: [], differs: [] };
  const columns = [["race_labels", page.labels, sameLabels], [DISTANCE_COLUMN, page.distanceM, (was, now) => Number(was) === now]];
  for (const [col, now, same] of columns) {
    const was = stored?.[col] ?? null;
    if (was === null && now === null) out.missing.push(col);
    else if (was === null) out.values[col] = now;
    else if (now !== null && !same(was, now)) out.differs.push(col);
  }
  return out;
}
