#!/usr/bin/env node
/**
 * slit-course-backfill.js - スリット隊形×コースの1日ごとの件数（slit_course_daily・slit_course_days、マイグレーション 226）の
 * 過去分を埋める CLI。オーナーが実行する。毎晩の Cron と同じ1日の処理（scripts/lib/slitCourseDailyJob.js）を呼ぶ。
 *
 *   node scripts/maintenance/slit-course-backfill.js --from=2019-04-01 --to=2019-04-30           # 数えるだけ（書かない）
 *   node scripts/maintenance/slit-course-backfill.js --from=2019-04-01 --to=2019-04-30 --apply   # 書く
 *
 * オプション:
 *   --from・--to=YYYY-MM-DD  両端を含む。1回は月ごとを目安に回す（1日あたり race_facts・run_facts の読みが2〜4回）
 *   --apply                  書く（無ければ数えて件数を出すだけ）
 *   --force                  済んだ日も数え直す（数え方の版を上げたとき）
 *
 * 済んだ日（slit_course_days の会場ごとの races_total が race_facts と一致し、版が今の版）は飛ばす。会場の欠け・結果の届き遅れ
 * （races_total が増えた日）・古い版の日は数え直す。レース数が同じで着順・ST だけが訂正された日は見分けられず飛ばすので、
 * --force で数え直す（直近7日は毎晩の書き手が毎回数え直す。kb の期間は訂正が起きない）。
 * race_facts が0件の日は「facts なし」として最後に一覧を出し、終了コード1で終える（kb の組み立てが先。ADR-0113）。
 * --apply の最後に、画面が読む12通りの答え（slit_course_board_cache、244）を1回作り直す（古い日を書いても window_to は
 * 変わらないので、作り直さないと全期間・365日の答えが古いまま）。lease を取らないので、毎晩の回（07:50・12:50 JST）の前後も避ける。
 * 夜間 JST 01〜05 時は race_facts_main が古い半月を組み立て直すので避ける。案: docs/design/wt-all-venues-board/db-draft.md §3-4
 */
import { isDirectRun } from "../lib/isDirectRun.js";
import { addDaysIso } from "../../src/pure/racerHistoryWindow.js";
import { SLIT_COURSE_RULE_VERSION } from "../../src/pure/slitCourseTally.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** @param {string[]} argv */
export function parseArgs(argv) {
  const opts = { from: null, to: null, apply: false, force: false };
  for (const a of argv) {
    if (a.startsWith("--from=")) opts.from = a.slice(7);
    else if (a.startsWith("--to=")) opts.to = a.slice(5);
    else if (a === "--apply") opts.apply = true;
    else if (a === "--force") opts.force = true;
    else throw new Error(`知らないオプション: ${a}`);
  }
  if (!DATE.test(opts.from ?? "") || !DATE.test(opts.to ?? "")) throw new Error("--from・--to を YYYY-MM-DD で指定する");
  if (opts.from > opts.to) throw new Error(`--from ${opts.from} が --to ${opts.to} より後`);
  return opts;
}

/**
 * 済んだ日か。印の表の会場ごとの races_total が race_facts の数と同じで、全会場が今の版
 * @param {Array<{venue_code: number, races_total: number, rule_version: number}>} dayRows
 * @param {Array<{venue_code: number, has_result: boolean, race_status: string|null}>} races
 */
export function isDayCurrent(dayRows, races) {
  const want = new Map();
  for (const r of races) {
    const v = Number(r.venue_code);
    want.set(v, (want.get(v) ?? 0) + (r.has_result === true && r.race_status !== "no_race" ? 1 : 0));
  }
  if (dayRows.length !== want.size) return false;
  return dayRows.every(
    (d) => Number(d.rule_version) === SLIT_COURSE_RULE_VERSION && want.get(Number(d.venue_code)) === Number(d.races_total),
  );
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  // 引数の検査（verify が読む）だけで .env を読まないよう、クライアントは実行のときに読み込む
  const { supabase, isSupabaseEnabled } = await import("../lib/supabaseClient.js");
  if (!isSupabaseEnabled()) throw new Error("Supabase の環境変数が未設定（SUPABASE_URL / SUPABASE_SERVICE_KEY）");
  const { processSlitCourseDay, readDayRaces, SC_DAYS_TABLE } = await import("../lib/slitCourseDailyJob.js");
  const dryRun = !opts.apply;
  console.log(`slit-course-backfill: ${opts.from}〜${opts.to}${dryRun ? "（数えるだけ。書くには --apply）" : "（書く）"}`);
  const computedAt = new Date().toISOString();
  const noFacts = [];
  const tally = { written: 0, skipped: 0, pending: 0, judged: 0, rows: 0 };
  for (let date = opts.from; date <= opts.to; date = addDaysIso(date, 1)) {
    const races = await readDayRaces(supabase, date);
    if (races.length === 0) {
      noFacts.push(date);
      continue;
    }
    if (!opts.force) {
      const { data, error } = await supabase
        .from(SC_DAYS_TABLE)
        .select("venue_code, races_total, rule_version")
        .eq("race_date", date);
      if (error) throw new Error(`${SC_DAYS_TABLE}（${date}）: ${error.message}`);
      if (isDayCurrent(data ?? [], races)) {
        tally.skipped += 1;
        continue;
      }
    }
    const res = await processSlitCourseDay({ client: supabase, date, dryRun, computedAt, races });
    if (res.status === "pending") tally.pending += 1;
    else {
      tally.written += 1;
      tally.judged += res.racesJudged;
      tally.rows += res.written;
    }
    console.log(`${date}: ${res.status} 数えた ${res.racesJudged}/${res.racesTotal}R 除いた ${JSON.stringify(res.excluded)} 書いた ${res.written}行`);
  }
  console.log(`\n数えた日 ${tally.written}・飛ばした日 ${tally.skipped}・結果の届き待ち ${tally.pending}・数えたレース ${tally.judged}・書いた行 ${tally.rows}`);
  console.log(dryRun ? "書いていない（--apply で書く）" : "書いた");
  if (!dryRun) {
    const { refreshSlitCourseBoard } = await import("../lib/slitCourseBoardRefresh.js");
    const board = await refreshSlitCourseBoard({ client: supabase, dryRun: false });
    console.log(`要約の表を作り直した: 書いた ${board.written}行・窓の終わり ${board.sourceTo}・ms ${JSON.stringify(board.ms)}`);
  }
  if (noFacts.length > 0) {
    console.error(`race_facts が0件の日（${noFacts.length}日）: ${noFacts.join(", ")}`);
    process.exitCode = 1;
  }
}

if (isDirectRun(import.meta.url)) {
  main().catch((error) => {
    console.error(`\n失敗: ${error.message}`);
    process.exit(1);
  });
}
