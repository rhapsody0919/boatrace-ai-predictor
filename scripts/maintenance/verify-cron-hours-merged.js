#!/usr/bin/env node
/**
 * guards: vercel.json の crons が Vercel の上限100本以下で、まとめた13組（下の表）の該当の分の起動の時刻（UTC の分と時）がまとめる前と同じであること、
 * 全 path で同じ path・同じ分・日・月・曜日の「時だけ違う行」が戻っていないこと、ADR-0117 の outer-alert-live の行があること。
 * 範囲は上の4点だけ。表に無い path（63 path のうち49）と、まとめた path の別の分の行は固定しない（全 path の集合の固定ではない）。
 * 期待（まとめる前の時刻）は下の表に写してある（BOA-1777、2026-12-22 の master の100本から。決めた言葉: 「cron の最適化をする必要があるのでは」）。
 */
import vercel from "../../vercel.json" with { type: "json" };
import { isDirectRun } from "../lib/isDirectRun.js";

const MAX_CRONS = 100;
const CRON_PREFIX = "/api/cron/";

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

/** 今の crons を壊した形（変異）。どれも check が落とさなければ、この verify が何も見ていない */
export function mutants(crons) {
  const copy = () => crons.map((c) => ({ ...c }));
  const row = (list, job) => list.find((c) => c.path === `${CRON_PREFIX}${job}`);
  const cases = [];
  const dropHour = copy();
  row(dropHour, "racer-news").schedule = "10 14 * * *";
  cases.push(["racer-news の時を1つ削る", dropHour]);
  const shiftHour = copy();
  row(shiftHour, "racer-news").schedule = "10 14,17 * * *";
  cases.push(["racer-news の時を1つずらす", shiftHour]);
  const split = copy();
  row(split, "kfile-sync").schedule = "0 22 * * *";
  split.push({ path: `${CRON_PREFIX}kfile-sync`, schedule: "0 3 * * *" });
  cases.push(["kfile-sync の時だけ違う行を戻す", split]);
  const over = copy();
  while (over.length <= MAX_CRONS) over.push({ path: `${CRON_PREFIX}extra-${over.length}`, schedule: "0 1 * * *" });
  cases.push(["101本にする", over]);
  const gone = copy().filter((c) => c.path !== `${CRON_PREFIX}outer-alert-live`);
  cases.push(["outer-alert-live を消す", gone]);
  const changed = copy();
  row(changed, "outer-alert-live").schedule = "*/3 21-23,0-14 * * *";
  cases.push(["outer-alert-live の式を変える", changed]);
  return cases;
}

if (isDirectRun(import.meta.url)) {
  const { crons } = vercel;
  const errors = check(crons);
  for (const [name, broken] of mutants(crons)) {
    if (check(broken).length === 0) errors.push(`変異「${name}」を check が検出できない（この verify が何も見ていない）`);
  }
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  console.log(`OK: crons ${crons.length} 本（上限 ${MAX_CRONS}）、13組の時刻の集合は前と同じ・変異6件を検出`);
}
