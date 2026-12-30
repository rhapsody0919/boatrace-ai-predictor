/**
 * スリット×コースの表の12通りの答え（slit_course_board_cache、マイグレーション 244）を作り直す。
 * 匿名の get_slit_course_board はこの表の1行を返すだけなので、日ごとの表を書いた後にここを呼ばないと答えが古いまま残る。
 * 毎晩の Cron（api/cron/slit-course-daily.js）と過去分の CLI（scripts/maintenance/slit-course-backfill.js）が呼ぶ。
 * 案: docs/design/wt-all-venues-board/db-draft.md §7-3
 * - 12通りを1回ずつ compute_slit_course_board で作る（PostgREST 経由は statement_timeout 8秒で切られる。全期間の1回は約0.8〜1.4秒）
 * - 12行を1回の upsert で書く。refreshed_at だけが違う行は書かない（変わらない行は書かない）。作り直した時刻と ms は report に出す
 * - 1回でも失敗したら書かずに throw（呼び手が outcome:"error" にする）。日ごとの表は済んでいるので次の回で作り直される
 */
import { upsertChangedRows } from "./unchangedRows.js";
import { runSlitCourseDailyJob } from "./slitCourseDailyJob.js";

export const SC_CACHE_TABLE = "slit_course_board_cache";
/** 画面の1号艇の級（all・A1・A2・B）×期間（90・365・全期間）。get_slit_course_board が受け付ける組と同じ */
export const BOARD_CLASSES = ["all", "A1", "A2", "B"];
export const BOARD_PERIODS = [
  ["90", 90],
  ["365", 365],
  ["all", null],
];

/** service_role だけが呼べる集計（244） */
export async function computeBoard(client, cls, days) {
  const { data, error } = await client.rpc("compute_slit_course_board", { p_class: cls, p_days: days });
  if (error) throw new Error(`compute_slit_course_board(${cls}, ${days}): ${error.message}`);
  return data;
}

/** DB の読みと書き（試験は差し替える） */
export const SC_BOARD_IO = { computeBoard, upsert: upsertChangedRows };

/**
 * 12通りを作り直して書く。dryRun は作るだけで書かない
 * @param {{client: object, dryRun: boolean, now?: Date, io?: typeof SC_BOARD_IO}} opts
 * @returns {Promise<{written: number, sourceTo: string|null, ms: Record<string, number>}>}
 */
export async function refreshSlitCourseBoard({ client, dryRun, now = new Date(), io = SC_BOARD_IO }) {
  const refreshedAt = now.toISOString();
  const rows = [];
  const ms = {};
  for (const cls of BOARD_CLASSES) {
    for (const [period, days] of BOARD_PERIODS) {
      const t = Date.now();
      const payload = await io.computeBoard(client, cls, days);
      ms[`${cls}-${period}`] = Date.now() - t;
      if (payload === null || typeof payload !== "object") throw new Error(`compute_slit_course_board(${cls}, ${days}) の戻りが jsonb でない`);
      rows.push({ board_class: cls, period, payload, source_to: payload.window_to ?? null, refreshed_at: refreshedAt });
    }
  }
  const res = await io.upsert(client, SC_CACHE_TABLE, rows, {
    onConflict: "board_class,period",
    keyColumns: ["board_class", "period"],
    // 既定の race_id はこの表に無い（既存行の読みが落ちる）
    chunkColumn: "board_class",
    label: SC_CACHE_TABLE,
    ignoreColumns: ["refreshed_at"],
    failOnFetchError: true,
    dryRun,
  });
  if (res.error) throw new Error(`${SC_CACHE_TABLE} の書き込みが失敗: ${res.error.message ?? res.error}`);
  return { written: res.written, sourceTo: rows[0].source_to, ms };
}

/**
 * 毎晩の回: 日ごとの表を数え直し、済んだら12通りを作り直す。日ごとの回が error か途中で止まった（stoppedAt）ときは作らない
 * （12:50 の補足の回か次の朝の回が、日ごとの表と一緒に作り直す）。結果の届き待ちの日がある途中（incomplete）でも作る
 * @param {Parameters<typeof runSlitCourseDailyJob>[0]} opts
 */
export async function runSlitCourseNightly(opts, { runDaily = runSlitCourseDailyJob, refresh = refreshSlitCourseBoard } = {}) {
  const res = await runDaily(opts);
  if (res.outcome !== "ok" || res.report?.stoppedAt) return res;
  try {
    const board = await refresh({ client: opts.client, dryRun: opts.dryRun, now: opts.now });
    return { ...res, report: { ...res.report, board } };
  } catch (e) {
    // 共通ラッパは run の throw を失敗の記録に載せない。作り直しの失敗を outcome:"error" にして残す
    return { ...res, outcome: "error", error: `要約の表の作り直し: ${e.message}`, report: res.report };
  }
}
