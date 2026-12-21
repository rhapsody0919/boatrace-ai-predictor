#!/usr/bin/env node
/**
 * backfill-course-daily-counts.js - 日ごとの数の表2つ（course_daily_counts・waku_nari_daily_counts、マイグレーション 233）の
 * 過去分を数え直す CLI。オーナーが実行する。毎晩の Cron と同じ RPC compute_course_daily_counts を月ごとに呼ぶ。
 *
 *   node scripts/maintenance/backfill-course-daily-counts.js                                   # 呼ぶ範囲を出すだけ（書かない）
 *   node scripts/maintenance/backfill-course-daily-counts.js --apply                           # races の最初の日〜今日の前日を数え直す
 *   node scripts/maintenance/backfill-course-daily-counts.js --from=2026-11-01 --to=2026-12-01 --apply
 *
 * オプション:
 *   --from=YYYY-MM-DD  含む。無ければ races の MIN(race_date)（始まりの日は直書きしない。過去分の取り込みで延びる）
 *   --to=YYYY-MM-DD    含まない。無ければ JST の今日
 *   --apply            呼ぶ（RPC は数えると同時に書くので、無ければ範囲を出すだけ）
 *
 * 同じ範囲を何度回しても、変わった行だけを書き無くなった行を消すので二重にならない。
 * 過去分の補い（scripts/maintenance/backfill-*）を回した後は、その範囲をこの CLI で数え直す（db-draft.md §4）。
 * 案: docs/design/waku-national-window/db-draft.md
 */
import { isDirectRun } from "../lib/isDirectRun.js";
import { computeCourseDailyCounts, monthSpans } from "../lib/courseDailyCountsJob.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** @param {string[]} argv */
export function parseArgs(argv) {
  const opts = { from: null, to: null, apply: false };
  for (const a of argv) {
    if (a.startsWith("--from=")) opts.from = a.slice(7);
    else if (a.startsWith("--to=")) opts.to = a.slice(5);
    else if (a === "--apply") opts.apply = true;
    else throw new Error(`知らないオプション: ${a}`);
  }
  for (const k of ["from", "to"]) {
    if (opts[k] !== null && !DATE.test(opts[k])) throw new Error(`--${k} を YYYY-MM-DD で指定する: ${opts[k]}`);
  }
  if (opts.from && opts.to && opts.from >= opts.to) throw new Error(`--from ${opts.from} が --to ${opts.to} 以後（--to は含まない）`);
  return opts;
}

async function firstRaceDate(client) {
  const { data, error } = await client.from("races").select("race_date").order("race_date", { ascending: true }).limit(1);
  if (error) throw new Error(`races の最初の日: ${error.message}`);
  if (!data?.[0]?.race_date) throw new Error("races が0行");
  return data[0].race_date;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  // 引数の検査（verify が読む）だけで .env を読まないよう、クライアントは実行のときに読み込む
  const { supabase, isSupabaseEnabled } = await import("../lib/supabaseClient.js");
  if (!isSupabaseEnabled()) throw new Error("Supabase の環境変数が未設定（SUPABASE_URL / SUPABASE_SERVICE_KEY）");
  const { toJstDateString } = await import("../lib/scrapeJobs/time.js");
  const from = opts.from ?? (await firstRaceDate(supabase));
  const to = opts.to ?? toJstDateString(new Date());
  const spans = monthSpans(from, to);
  console.log(`backfill-course-daily-counts: [${from}, ${to}) を ${spans.length} 回${opts.apply ? "（書く）" : "（範囲だけ。書くには --apply）"}`);
  if (!opts.apply) return;
  let runs = 0;
  for (const [f, t] of spans) {
    const res = await computeCourseDailyCounts(supabase, f, t);
    runs += res.runs;
    console.log(`[${f}, ${t}): 走 ${res.runs} コース 書いた ${res.course.written}・消した ${res.course.deleted} 枠 書いた ${res.waku.written}・消した ${res.waku.deleted}`);
  }
  // 期待は0でない（範囲に着順の付いたレースがあるはず）。0は取り込みか RPC の誤り
  if (runs === 0) throw new Error(`[${from}, ${to}) で数えた走が0`);
  console.log(`完了: 走 ${runs}`);
}

if (isDirectRun(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
