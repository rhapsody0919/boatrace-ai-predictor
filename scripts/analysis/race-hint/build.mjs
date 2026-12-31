#!/usr/bin/env node
/**
 * 龍神ヒントの静的な値（src/data/raceHint/）を、月ごとの書き出し（1行の形は rows.mjs の頭）から作る。DB には接続しない。
 *
 *   node scripts/analysis/race-hint/build.mjs <書き出しの置き場> <終わりの日 YYYY-MM-DD>
 *
 * - cells.json: 会場・級の組・風・F・前付け・モーターごとの [レース数, 1着の数]（2019-05-01 から終わりの日まで）、
 *   級×コースの平均（直近3期）、①が負けた時の上位3つ、風5m以上で10走以上ある選手の [コース, 走, 1着]（直近3期）
 * - loss.json: ①が負けた時の、勝った艇と決まり手の内訳の全部
 * 本人のコース別の成績は持たない（画面がデータ出走表と同じ公式の期別成績から出す）。
 * どちらも過去の集計の事実で、縮めの強さ m は候補を並べる順にだけ使う（画面に出さない）
 *
 * 作り方の注意（値は直していない）:
 * - モーターの入れ替えは「会場の1日の8割以上が 0.00 か空」で見分ける。大村の 2020-02-18 は全艇 0.00 で、入れ替えでなくても
 *   そこから90日のモーターを使わない
 * - 2019年4月に入れ替えた5会場は、集計が 2019-05-01 からなので入れ替えとして拾えず、90日の除外がかからない
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { MAIN_FROM, parseRace } from "./rows.mjs";
import { walk } from "./tables.mjs";

const FROM = "2019-05-01";
const COURSES = [1, 2, 3, 4, 5, 6];
/** 風5m以上の本人の値を持つ走数の下限（目安・根拠なし） */
const WIND_RUNS = 10;

/** 終わりの日より前に締まった直近3期。級別の期の集計は 5/1〜10/31 と 11/1〜4/30 */
export function recentTerms(to) {
  const [y, m] = to.split("-").map(Number);
  if (m >= 11) return { from: `${y - 1}-05-01`, to: `${y}-10-31` };
  if (m >= 5) return { from: `${y - 2}-11-01`, to: `${y}-04-30` };
  return { from: `${y - 2}-05-01`, to: `${y - 1}-10-31` };
}

/** ベータ二項の経験ベイズの強さ m = p(1−p)/τ²。cells は [n, x, p0] */
function strength(cells) {
  let w = 0,
    v = 0,
    p = 0,
    k = 0;
  for (const [n, x, p0] of cells) {
    if (!n || p0 == null) continue;
    w += n;
    v += n * (x / n - p0) ** 2;
    p += n * p0;
    k++;
  }
  if (!w) return null;
  const pbar = p / w;
  const spread = v / w - (pbar * (1 - pbar) * k) / w;
  return Math.round((pbar * (1 - pbar)) / Math.max(spread, 1e-6));
}

// 直近3期の、選手ごとのコース別 [走, 1着] を6コース分
function ownRuns(people, terms) {
  const rows = {};
  for (const [id, p] of [...people].sort((a, b) => a[0] - b[0])) {
    const runs = p.runs.filter(
      (x) => x.date >= terms.from && x.date <= terms.to,
    );
    if (!id || !runs.length) continue;
    const byCourse = (keep) =>
      COURSES.map((c) => {
        const list = runs.filter((x) => x.c === c && keep(x));
        return [list.length, list.filter((x) => x.win).length];
      });
    rows[id] = {
      g: p.g,
      all: byCourse(() => true),
      wind: byCourse((x) => x.w),
    };
  }
  return rows;
}

// 風5m以上の本人は、10走以上あるコースだけを [コース, 走, 1着, …] で持つ
function windOf(own) {
  return Object.fromEntries(
    Object.entries(own)
      .map(([id, { wind }]) => [
        id,
        wind.flatMap(([n, x], i) => (n >= WIND_RUNS ? [i + 1, n, x] : [])),
      ])
      .filter(([, list]) => list.length),
  );
}

// キー「種類|軸1|軸2…」の表を、種類ごとの軸の一覧と数の並びにする。single は n=x の表
function pack(T, single = false) {
  const kinds = {};
  for (const key of Object.keys(T).sort()) {
    const [kind, ...parts] = key.split("|");
    const axes = (kinds[kind] ??= parts.map(() => new Set()));
    parts.forEach((x, i) => axes[i].add(x));
  }
  return Object.fromEntries(
    Object.entries(kinds).map(([kind, sets]) => {
      const axes = sets.map((s) => [...s].sort());
      const keys = axes.reduce(
        (list, values) => list.flatMap((k) => values.map((x) => `${k}|${x}`)),
        [kind],
      );
      const v = keys.flatMap((k) =>
        single ? [T[k]?.[0] ?? 0] : (T[k] ?? [0, 0]),
      );
      return [kind, { axes, v, ...(single && { single }) }];
    }),
  );
}

// 会場か全国×級の組ごとの [①以外が勝ったレース, 艇番, 決まり手, 回数, …, [1つ目の艇の勝ち, 2つ目の艇の勝ち]]
// （多い順に3つ。一言はここから作る。末尾の勝ちは閉じた形の割合で、内訳の loss.json を読まずに出すため）
export function topLosses(loss) {
  const groups = {};
  for (const [key, [n]] of Object.entries(loss)) {
    const [, at, pair, boat, way] = key.split("|");
    (groups[`${at}|${pair}`] ??= []).push([Number(boat), way, n]);
  }
  return Object.fromEntries(
    Object.keys(groups)
      .sort()
      .map((k) => {
        const rows = groups[k].sort((a, b) => b[2] - a[2] || a[0] - b[0]);
        const total = rows.reduce((sum, r) => sum + r[2], 0);
        const winsOf = ([boat]) =>
          rows.filter((r) => r[0] === boat).reduce((sum, r) => sum + r[2], 0);
        return [
          k,
          [total, ...rows.slice(0, 3).flat(), rows.slice(0, 2).map(winsOf)],
        ];
      }),
  );
}

/** 族ごとの強さ。比べる相手は base(鍵) の率 */
function strengths(T, own) {
  const rate = (k) => (T[k] ? T[k][1] / T[k][0] : null);
  const family = (re, base) =>
    strength(
      Object.keys(T)
        .filter((k) => re.test(k))
        .map((k) => [...T[k], rate(base(k.split("|")))]),
    );
  const lanes = (courses) =>
    strength(
      Object.values(own).flatMap(({ g, all }) =>
        courses.map((c) => [...all[c - 1], rate(`gcourse|${g}|${c}`)]),
      ),
    );
  return {
    one: lanes([1]),
    lane: lanes(COURSES.slice(1)),
    F: family(/^F\|.*\|1$/, (k) => `F|${k[1]}|${k[2]}|0`),
    venue: family(/^venue\|/, (k) => `pair|${k[1]}`),
    wind: family(/^vwind\|.*\|5m以上$/, (k) => `venue|${k[1]}|${k[2]}`),
    motor1: family(/^m1\|.*\|(高|低)$/, (k) => `mall|${k[1]}`),
    motorK: family(/^mk\|/, (k) => `mkall|${k[1]}|${k[2]}`),
    front: family(/^front\|.*\|1$/, (k) => `front|${k[1]}|0`),
  };
}

export function build(lines, to) {
  const races = lines
    .map(parseRace)
    .filter((r) => r.date >= FROM && r.date <= to)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const terms = recentTerms(to);
  const { T, people } = walk(races, terms);
  const own = ownRuns(people, terms);
  const meta = {
    from: FROM,
    to,
    terms,
    flyingFrom: MAIN_FROM,
    m: strengths(T, own),
  };
  const isLoss = ([k]) => k.startsWith("loss|");
  const loss = Object.fromEntries(Object.entries(T).filter(isLoss));
  const rest = Object.fromEntries(Object.entries(T).filter((e) => !isLoss(e)));
  return {
    cells: {
      meta,
      kinds: pack(rest),
      top: topLosses(loss),
      wind: windOf(own),
    },
    loss: { kinds: pack(loss, true) },
  };
}

// 月の抜けがあると値が黙って欠けるので止める
function readExport(dir, to) {
  const files = readdirSync(dir)
    .filter(
      (f) => /^\d{4}-\d{2}\.txt$/.test(f) && f.slice(0, 7) <= to.slice(0, 7),
    )
    .sort();
  const [y, m] = to.slice(0, 7).split("-").map(Number);
  const months = (y - 2019) * 12 + m - 4 + 1;
  if (files[0] !== "2019-04.txt" || files.length !== months)
    throw new Error(`書き出しの月が足りない（${files.length}/${months}本）`);
  return files.flatMap((f) =>
    readFileSync(`${dir}/${f}`, "utf8").split("\n").filter(Boolean),
  );
}

if (process.argv[1]?.endsWith("build.mjs")) {
  const [dir, to] = process.argv.slice(2);
  if (!dir || !/^\d{4}-\d{2}-\d{2}$/.test(to ?? ""))
    throw new Error("使い方: build.mjs <書き出しの置き場> <終わりの日>");
  const out = build(readExport(dir, to), to);
  const dest = new URL("../../../src/data/raceHint/", import.meta.url);
  mkdirSync(dest, { recursive: true });
  for (const [name, value] of Object.entries(out))
    writeFileSync(new URL(`${name}.json`, dest), `${JSON.stringify(value)}\n`);
  console.log(`風の本人 ${Object.keys(out.cells.wind).length}人`);
}
