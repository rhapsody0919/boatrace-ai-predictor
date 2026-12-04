/**
 * スリット隊形×コースの1日ごとの件数（slit_course_daily・slit_course_days、マイグレーション 226）を数えて書く。
 * 毎晩の Cron（api/cron/slit-course-daily.js）と過去分の CLI（scripts/maintenance/slit-course-backfill.js）が同じ1日の処理を呼ぶ。
 * 案: docs/design/wt-all-venues-board/db-draft.md §3。外部サイトへの通信は無い（DB の読み書きだけ。ADR-0066 改訂1）
 * - 読み: race_facts・run_facts を race_id の範囲（PK の順）で読む。race_date の索引は無い
 * - 書き: 1日ずつ、slit_course_daily の40行を1回の要求で書き（不変条件。RPC が書きかけの日を見分ける）、最後に slit_course_days
 * - 失敗は握りつぶさない（throw）。書きかけの日は RPC が数えず、次の回が同じ日をやり直す
 */
import { fetchAll } from "./supabaseClient.js";
import { upsertChangedRows } from "./unchangedRows.js";
import { checkFactsCoverWindow, checkRunFactsCoverWindow } from "./factsWindowGuard.js";
import { addDaysIso } from "../../src/pure/racerHistoryWindow.js";
import { SLIT_COURSE_RULE_VERSION, tallySlitCourseDay } from "../../src/pure/slitCourseTally.js";

export const SC_DAILY_TABLE = "slit_course_daily";
export const SC_DAYS_TABLE = "slit_course_days";
export const SC_WINDOW_DAYS = 7;
/** 本体の期間の始め。これより前（kb）は race_results と比べる結果の届き待ちを見ない（kb の結果は race_results に無い） */
export const MAIN_ERA_FROM = "2025-12-03";

const RACE_COLS = "race_id, venue_code, has_result, race_status, finish_order";
const RUN_COLS =
  "race_id, boat_number, course, start_timing, is_flying, is_late_start, finish_mark, finish_code, finish_rank, racer_class";

const dayRange = (q, date) => q.gte("race_id", date).lt("race_id", `${date}-99`);

/** その日の race_facts（race_id の順） */
export const readDayRaces = (client, date) =>
  fetchAll("race_facts", RACE_COLS, (q) => dayRange(q, date).order("race_id"), { client });

/** その日の run_facts（race_id・艇番の順） */
export const readDayRuns = (client, date) =>
  fetchAll("run_facts", RUN_COLS, (q) => dayRange(q, date).order("race_id").order("boat_number"), { client });

/** その日の race_results の結果あり（rank1 がある）の件数 */
export async function countDayResults(client, date) {
  const { count, error } = await dayRange(
    client.from("race_results").select("race_id", { count: "exact", head: true }),
    date,
  ).not("rank1", "is", null);
  if (error) throw new Error(`race_results の件数（${date}）: ${error.message}`);
  return count;
}

/** DB の読みと書き（試験は差し替える） */
export const SC_DB_IO = {
  readDayRaces,
  readDayRuns,
  countDayResults,
  upsert: upsertChangedRows,
  // facts が窓を埋めていなければ throw（小さい母数を成功として書かない）
  checkFactsCover: async (client, from, to) => {
    await checkFactsCoverWindow(client, from, to);
    await checkRunFactsCoverWindow(client, from, to);
  },
};

const upsertOrThrow = async (upsert, client, table, rows, keyColumns, extra, dryRun) => {
  const res = await upsert(client, table, rows, {
    onConflict: keyColumns.join(","),
    keyColumns,
    label: table,
    chunkColumn: "race_date",
    chunkSize: 1,
    fullPageRows: 1000,
    // 既存行が読めないとき全行を書く側に倒さない（読めないまま書くと、書きかけの判定の前提が崩れる）
    failOnFetchError: true,
    dryRun,
    ...extra,
  });
  if (res.error) throw new Error(`${table} の書き込みが失敗: ${res.error.message ?? res.error}`);
  return res.written;
};

/**
 * 1日分を数えて書く。結果が race_facts に届いていない日（本体の期間）は書かずに pending、race_facts が0件の日は書かずに empty を返す
 * @param {{client: object, date: string, dryRun: boolean, computedAt: string, races?: object[],
 *   io?: typeof SC_DB_IO}} opts races を渡すと race_facts を読み直さない（CLI が飛ばしの判定で読んだ物）
 * @returns {Promise<{date: string, status: "written"|"pending"|"empty", racesTotal: number, racesJudged: number,
 *   excluded: Record<string, number>, boat1None: number, written: number}>}
 */
export async function processSlitCourseDay({ client, date, dryRun, computedAt, races, io = SC_DB_IO }) {
  const dayRaces = races ?? (await io.readDayRaces(client, date));
  const base = { date, racesTotal: 0, racesJudged: 0, excluded: {}, boat1None: 0, written: 0 };
  // 開催の無い日・facts の組み立て前の日に0の行を書かない（RPC は印の無い日を数えないが、表を0の行で埋めない）
  if (dayRaces.length === 0) return { ...base, status: "empty" };
  if (date >= MAIN_ERA_FROM) {
    const withResult = dayRaces.filter((r) => r.has_result === true).length;
    const results = await io.countDayResults(client, date);
    if (results > withResult) return { ...base, status: "pending" };
  }
  const runs = await io.readDayRuns(client, date);
  const { dailyRows, dayRows } = tallySlitCourseDay({ raceDate: date, races: dayRaces, runs, computedAt });
  let written = await upsertOrThrow(io.upsert, client, SC_DAILY_TABLE, dailyRows, ["race_date", "boat1_class", "form"], {}, dryRun);
  written += await upsertOrThrow(
    io.upsert, client, SC_DAYS_TABLE, dayRows, ["race_date", "venue_code"], { ignoreColumns: ["computed_at"] }, dryRun,
  );
  const excluded = {};
  for (const d of dayRows) for (const [k, v] of Object.entries(d.excluded)) excluded[k] = (excluded[k] ?? 0) + v;
  return {
    ...base,
    status: "written",
    racesTotal: dayRows.reduce((s, d) => s + d.races_total, 0),
    racesJudged: dayRows.reduce((s, d) => s + d.races_judged, 0),
    excluded,
    boat1None: dailyRows.find((r) => r.boat1_class === "none" && r.form === "all").races,
    written,
  };
}

/**
 * 毎晩の窓 [JST の昨日−6, 昨日] を1日ずつ数え直す。取り逃した日・結果の訂正は次の回で取り直される
 * @param {{client: object, today: string, dryRun: boolean, now?: Date, shouldStop?: () => boolean,
 *   io?: typeof SC_DB_IO, log?: (s: string) => void}} opts
 */
export async function runSlitCourseDailyJob(opts) {
  try {
    return await runWindow(opts);
  } catch (e) {
    // 共通ラッパは run の throw を失敗の記録（scrape_job_state）に載せない。読み・書きの throw を outcome: "error" にして残す
    return { outcome: "error", error: e.message };
  }
}

async function runWindow({
  client,
  today,
  dryRun,
  now = new Date(),
  shouldStop = () => false,
  io = SC_DB_IO,
  log = console.log,
}) {
  const to = addDaysIso(today, -1);
  const from = addDaysIso(today, -SC_WINDOW_DAYS);
  const startedAt = Date.now();
  await io.checkFactsCover(client, from, to);
  const computedAt = now.toISOString();
  const days = [];
  for (let date = from; date <= to; date = addDaysIso(date, 1)) {
    if (shouldStop()) return { outcome: "ok", incomplete: true, rowsWritten: 0, report: { stoppedAt: date, days } };
    days.push(await processSlitCourseDay({ client, date, dryRun, computedAt, io }));
  }
  const done = days.filter((d) => d.status === "written");
  const judged = done.reduce((s, d) => s + d.racesJudged, 0);
  const written = done.reduce((s, d) => s + d.written, 0);
  const pending = days.filter((d) => d.status === "pending").map((d) => d.date);
  const empty = days.filter((d) => d.status === "empty").map((d) => d.date);
  const excluded = {};
  for (const d of done) for (const [k, v] of Object.entries(d.excluded)) excluded[k] = (excluded[k] ?? 0) + v;
  const report = {
    from,
    to,
    ruleVersion: SLIT_COURSE_RULE_VERSION,
    daysWritten: done.length,
    pending,
    empty,
    racesTotal: done.reduce((s, d) => s + d.racesTotal, 0),
    racesJudged: judged,
    excluded,
    boat1None: done.reduce((s, d) => s + d.boat1None, 0),
    written,
    ms: Date.now() - startedAt,
  };
  log(`${SC_DAILY_TABLE}: ${JSON.stringify(report)}`);
  // 窓の最古の日がまだ届き待ちなら、次の回で窓から落ちて二度と数えられない。黙って欠けにせず error にする
  if (pending.includes(from))
    return { outcome: "error", error: `${from} の結果が race_facts に届かないまま窓から落ちる（race_facts_main を確かめる）`, report };
  // 書いた日が無く届き待ちがあるなら、誤りでなく途中（補足の回が取り直す）。届き待ちも無ければ下の0件の関門で error
  if (done.length === 0 && pending.length > 0) return { outcome: "ok", incomplete: true, rowsWritten: 0, report };
  // 期待は0でない（窓に開催日は必ずある）。0は facts の読みか判定の誤り
  if (judged === 0) return { outcome: "error", error: `窓 ${from}〜${to} で数えたレースが0`, report };
  // 共通ラッパの0件の関門は rowsParsed を見る。値の変わらない日は書き込み0件が正常
  return { outcome: "ok", incomplete: pending.length > 0, rowsWritten: written, rowsParsed: judged, rowsExpected: 1, report };
}
