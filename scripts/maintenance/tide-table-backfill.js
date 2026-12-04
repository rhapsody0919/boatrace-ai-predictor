#!/usr/bin/env node
/**
 * tide-table-backfill.js - 気象庁の潮位表（推算）の過去分（2019〜前年）を tide_station_daily に取り込む CLI。オーナーが実行する。
 * 今年と翌年は Cron（api/cron/tide-table.js）が取る。過去分は CLI で取る（ADR-0066:35、docs/design/data-gaps/db-draft.md §2）。
 *
 *   node scripts/maintenance/tide-table-backfill.js            # 取って読み、書く予定の数を出す（書かない）
 *   node scripts/maintenance/tide-table-backfill.js --apply    # 書く（済みの地点×年は取らない）
 *
 * オプション:
 *   --apply           書く（無ければ数えるだけ）
 *   --from=YYYY       始まりの年（既定 2019）
 *   --to=YYYY         終わりの年（既定は JST の今年の前の年。今年以降は拒む＝Cron の持ち分）
 *   --station=XX      1地点だけ（既定は11地点すべて）
 *   --force           済みの地点×年も取り直す（変わった行だけ書く）
 *
 * 取得は1ファイル約50KB、間隔3秒（2019〜2025 の11地点で77ファイル、約4分）。backfill_progress（source='jma_tide'）の done は
 * 行の upsert の後だけ書く。過去の年の 404 は異常（retry）。1つでも失敗すれば終了コード 1。
 */
import { isDirectRun } from "../lib/isDirectRun.js";
import { STATION_CODES, unitIdOf } from "../lib/tideTableJob.js";

export const FIRST_YEAR = 2019;
const GAP_MS = 3000;

/**
 * @param {string[]} argv
 * @param {number} thisYear JST の今年
 */
export function parseArgs(argv, thisYear) {
  const opts = { apply: false, from: FIRST_YEAR, to: thisYear - 1, station: null, force: false };
  for (const a of argv) {
    if (a === "--apply") opts.apply = true;
    else if (a === "--force") opts.force = true;
    else if (a.startsWith("--from=")) opts.from = Number(a.slice(7));
    else if (a.startsWith("--to=")) opts.to = Number(a.slice(5));
    else if (a.startsWith("--station=")) opts.station = a.slice(10);
    else throw new Error(`知らないオプション: ${a}`);
  }
  if (!Number.isInteger(opts.from) || !Number.isInteger(opts.to)) throw new Error("--from・--to は年（YYYY）");
  if (opts.from < FIRST_YEAR || opts.to >= thisYear || opts.from > opts.to) {
    throw new Error(`年は ${FIRST_YEAR}〜${thisYear - 1} の中で、始まり ≤ 終わり（今年以降は Cron の持ち分）: ${opts.from}〜${opts.to}`);
  }
  if (opts.station !== null && !STATION_CODES.includes(opts.station)) throw new Error(`知らない地点: ${opts.station}（${STATION_CODES.join("・")}）`);
  return opts;
}

/** 取る地点×年（純関数）。済みは --force のときだけ含める */
export function unitsToFetch(opts, doneUnits) {
  const codes = opts.station ? [opts.station] : STATION_CODES;
  const out = [];
  for (let year = opts.from; year <= opts.to; year += 1) {
    for (const code of codes) if (opts.force || !doneUnits.has(unitIdOf(year, code))) out.push({ year, code, refresh: doneUnits.has(unitIdOf(year, code)) });
  }
  return out;
}

async function main() {
  const thisYear = Number(new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 4));
  const opts = parseArgs(process.argv.slice(2), thisYear);
  // 引数の検査（verify が読む）だけで .env.local を読まないよう、クライアントは実行のときに読み込む
  const { supabase, isSupabaseEnabled } = await import("../lib/supabaseClient.js");
  if (!isSupabaseEnabled()) throw new Error("Supabase の環境変数が未設定（SUPABASE_URL / SUPABASE_SERVICE_KEY）");
  const { importStationYear, readDoneUnits, writeProgress, progressRowOf } = await import("../lib/tideTableJob.js");
  const years = Array.from({ length: opts.to - opts.from + 1 }, (_, i) => opts.from + i);
  const units = unitsToFetch(opts, await readDoneUnits(supabase, years));
  console.log(`tide-table-backfill: ${opts.from}〜${opts.to} の ${units.length} ファイル${opts.apply ? "（書く）" : "（数えるだけ。書くには --apply）"}`);
  let failed = 0;
  for (const [i, unit] of units.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, GAP_MS));
    const fetchJma = (url) => fetch(url, { headers: { "User-Agent": "boatai-tide-backfill" } });
    const r = await importStationYear(unit, { fetch: fetchJma, client: supabase, live: opts.apply, isCurrentYear: true });
    if (opts.apply && !(unit.refresh && r.status !== "done")) await writeProgress(supabase, progressRowOf(unit, r, new Date().toISOString()));
    if (r.status === "retry") failed += 1;
    console.log(`  ${unit.year}/${unit.code}: ${r.status}${r.rows != null ? ` ${r.rows}行` : ""}${r.written != null ? ` 書いた ${r.written}` : ""}${r.error ? ` ${r.error}` : ""}`);
  }
  console.log(`tide-table-backfill: 失敗 ${failed}`);
  if (failed > 0) process.exitCode = 1;
}

if (isDirectRun(import.meta.url)) {
  main().catch((e) => {
    console.error(`tide-table-backfill: ${e.message}`);
    process.exitCode = 1;
  });
}
