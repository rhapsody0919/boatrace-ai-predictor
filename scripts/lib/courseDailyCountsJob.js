/**
 * 枠別のコース別成績の全国の行と枠なり進入率の比べる相手の、日ごとの数の表2つ（course_daily_counts・waku_nari_daily_counts、
 * マイグレーション 233）を数え直す。毎晩の Cron（api/cron/course-daily-counts.js）と過去分の CLI
 * （scripts/maintenance/backfill-course-daily-counts.js）が同じ RPC compute_course_daily_counts（service_role だけ）を呼ぶ。
 * 数えるのも書くのも SQL 側で、変わった行だけを書き、無くなった行を消す（再実行で二重にならない）。
 * 外部サイトへの通信は無い（DB の中の集計。ADR-0066 改訂1）。案: docs/design/waku-national-window/db-draft.md §4
 */
import { KFILE_SYNC_LOOKBACK_DAYS } from "./kfileSync.js";
import { CANCELLATION_CLEAR_LOOKBACK_DAYS } from "./scrapeJobs/resultHandlers.js";
import { addDaysIso } from "../../src/pure/racerHistoryWindow.js";

export const COURSE_DAILY_RPC = "compute_course_daily_counts";
/** RPC が1回に受ける日数の上限（233 の関数の検査と同じ） */
export const COURSE_DAILY_MAX_SPAN_DAYS = 62;
/**
 * 毎晩の窓の日数。当社の値が後から変わるのは、Kファイルの同期が進入を後から埋める範囲と、誤った中止を外す範囲だけ
 * （db-draft.md §4、official-data-spec 2026-12-12）。直書きせず2つの定数の大きい方を取る
 */
export const COURSE_DAILY_WINDOW_DAYS = Math.max(KFILE_SYNC_LOOKBACK_DAYS, CANCELLATION_CLEAR_LOOKBACK_DAYS);

/** 毎晩の窓 [today−N, today)。today は JST の日付（共通ラッパの targetDate） */
export const nightlyWindow = (today) => ({ from: addDaysIso(today, -COURSE_DAILY_WINDOW_DAYS), to: today });

/**
 * [from, to)（to を含まない）を RPC の上限以下の暦の月に分ける。過去分の CLI が使う
 * @returns {Array<[string, string]>} 古い順。各組も [始め, 終わり) で、終わりは次の組の始め
 */
export function monthSpans(from, to) {
  const out = [];
  let start = from;
  while (start < to) {
    const [y, m] = start.split("-").map(Number);
    const nextMonth = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    const end = nextMonth < to ? nextMonth : to;
    out.push([start, end]);
    start = end;
  }
  return out;
}

/**
 * RPC を1回呼ぶ。失敗は throw（握りつぶして「数え直した」にしない）
 * @returns {Promise<{runs: number, course: {written: number, deleted: number}, waku: {written: number, deleted: number}}>}
 */
export async function computeCourseDailyCounts(client, from, to) {
  const { data, error } = await client.rpc(COURSE_DAILY_RPC, { p_from: from, p_to: to });
  if (error) throw new Error(`${COURSE_DAILY_RPC}(${from}〜${to}) が失敗: ${error.message ?? error}`);
  if (data == null || typeof data.runs !== "number") {
    throw new Error(`${COURSE_DAILY_RPC}(${from}〜${to}) の返り値が想定と違う: ${JSON.stringify(data)}`);
  }
  return data;
}

const writtenOf = (r) => r.course.written + r.course.deleted + r.waku.written + r.waku.deleted;

/**
 * 毎晩の窓を数え直す。shadow は RPC を呼ばない（RPC は数えると同時に書くので、書かずに数える道が無い）
 * @param {{client: object, today: string, dryRun: boolean, log?: (s: string) => void}} opts
 */
export async function runCourseDailyCountsJob({ client, today, dryRun, log = console.log }) {
  const { from, to } = nightlyWindow(today);
  if (dryRun) {
    log(`course_daily_counts: shadow のため RPC を呼ばない（窓 ${from}〜${to} の前日まで）`);
    return { outcome: "ok", rowsWritten: 0, report: { from, to, skipped: "shadow" } };
  }
  const startedAt = Date.now();
  let res;
  try {
    res = await computeCourseDailyCounts(client, from, to);
  } catch (e) {
    // 共通ラッパは run の throw を失敗の記録（scrape_job_state）に載せない。outcome: "error" にして残す
    return { outcome: "error", error: e.message };
  }
  const report = { from, to, ...res, ms: Date.now() - startedAt };
  log(`course_daily_counts: ${JSON.stringify(report)}`);
  // 期待は0でない（14日の窓に着順の付いたレースは必ずある）。0は取り込みか RPC の誤り
  if (res.runs === 0) return { outcome: "error", error: `窓 ${from}〜${to} で数えた走が0`, report };
  // 値の変わらない日は書き込み0件が正常。共通ラッパの0件の関門は rowsParsed（数えた走）を見る
  return { outcome: "ok", rowsWritten: writtenOf(res), rowsParsed: res.runs, rowsExpected: 1, report };
}
