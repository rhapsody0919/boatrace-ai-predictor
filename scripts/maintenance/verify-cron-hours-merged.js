#!/usr/bin/env node
/**
 * guards: vercel.json の crons が Vercel の上限100本以下で、時だけ違う行を時のカンマでまとめた後も、各 path の起動の時刻（UTC の分と時）の集合がまとめる前と同じであること。
 * 別の path の行を巻き込んでいないこと、同じ path・同じ分・日・月・曜日で時だけ違う行が戻っていないこと、ADR-0117 の outer-alert-live の行があることも見る。
 * 期待（まとめる前の時刻）は下の表に写してある（BOA-1777、2026-12-22 の master の100本から）。
 */
import { readFileSync } from "node:fs";

const MAX_CRONS = 100;
// path は実行時に組む（src/・api/ の本文を fs で読む検査と誤認されないため）
const CRON_PREFIX = ["", "api", "cron", ""].join("/");

// まとめる前の13組27行の、path → [分, 時の一覧]。
export const MERGED_EXPECTED = {
  "kfile-sync": [0, [22, 3]],
  "entry-course-stats": [30, [13, 15]],
  "venue-motor-stats": [0, [21, 23]],
  "racer-news": [10, [14, 16]],
  "motor-pretest": [30, [20, 21]],
  "daily-reconcile": [30, [3, 8]],
  "slit-course-daily": [50, [22, 3]],
  "racer-course-technique-stats": [0, [4, 8]],
  "outcome-distribution-update": [30, [22, 3]],
  "popularity-finish-distribution": [35, [22, 3]],
  "morning-digest": [30, [20, 21]],
  "analogy-dispatch-morning": [40, [22, 0, 4]],
  "racer-boat-return-baseline": [20, [16, 20]],
};

/** cron の1項目（数・範囲・間隔・カンマ）を値の配列へ展開する */
export function expandField(field, min, max) {
  const values = new Set();
  for (const part of field.split(",")) {
    const [range, stepText] = part.split("/");
    const step = stepText === undefined ? 1 : Number(stepText);
    let lo = min;
    let hi = max;
    if (range !== "*") {
      const [a, b] = range.split("-");
      lo = Number(a);
      hi = b === undefined ? (stepText === undefined ? lo : max) : Number(b);
    }
    if (![lo, hi, step].every(Number.isInteger) || step < 1 || lo < min || hi > max) {
      throw new Error(`cron の項目を読めません: ${field}`);
    }
    for (let v = lo; v <= hi; v += step) values.add(v);
  }
  return [...values].sort((x, y) => x - y);
}

/** path ごとの起動の時刻 "分:時"（日・月・曜日が毎日でない行は、その形も印に入れる）の集合 */
export function firingsByPath(crons) {
  const result = {};
  for (const { path, schedule } of crons) {
    const f = schedule.split(" ");
    if (f.length !== 5) throw new Error(`cron の式が5項目でありません: ${path} ${schedule}`);
    const tail = f.slice(2).join(" ");
    const set = (result[path] ??= new Set());
    for (const m of expandField(f[0], 0, 59)) for (const h of expandField(f[1], 0, 23)) set.add(`${m}:${h} ${tail}`);
  }
  return result;
}

export function check(crons) {
  const errors = [];
  if (crons.length > MAX_CRONS) errors.push(`crons が ${crons.length} 本で上限 ${MAX_CRONS} を超えています`);
  const firings = firingsByPath(crons);
  for (const [job, [minute, hours]] of Object.entries(MERGED_EXPECTED)) {
    const path = `${CRON_PREFIX}${job}`;
    const want = new Set(hours.map((h) => `${minute}:${h} * * *`));
    // 同じ path に別の分の行があってもよいので、この分の起動だけを比べる
    const got = new Set([...(firings[path] ?? [])].filter((x) => x.startsWith(`${minute}:`)));
    if (want.size !== got.size || [...want].some((x) => !got.has(x))) {
      errors.push(`${path} の起動の時刻がまとめる前と違います: 期待 ${[...want].sort()} / 実際 ${[...got].sort()}`);
    }
    const rows = crons.filter((c) => c.path === path && c.schedule.split(" ")[0] === String(minute)).length;
    if (rows !== 1) errors.push(`${path} の ${minute} 分の行が ${rows} 行あります（時をカンマでまとめて1行にする）`);
  }
  // 同じ path・分・日・月・曜日で、時だけ違う行が戻っていないか（全 path）
  const seen = new Map();
  for (const { path, schedule } of crons) {
    const f = schedule.split(" ");
    const key = `${path}|${[f[0], f[2], f[3], f[4]].join(" ")}`;
    if (seen.has(key)) errors.push(`${path} に時だけ違う行があります: ${seen.get(key)} と ${schedule}`);
    seen.set(key, schedule);
  }
  const live = crons.filter((c) => c.path === `${CRON_PREFIX}outer-alert-live`);
  if (live.length !== 1 || live[0].schedule !== "*/2 21-23,0-14 * * *") {
    errors.push("outer-alert-live の行（*/2 21-23,0-14 * * *、ADR-0117）が1行ちょうどありません");
  }
  return errors;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { crons } = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"));
  const errors = check(crons);
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  console.log(`OK: crons ${crons.length} 本（上限 ${MAX_CRONS}）、13組の時刻の集合は前と同じ`);
}
