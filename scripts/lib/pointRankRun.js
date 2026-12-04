
import { addDaysToDateString } from "./dateUtils.js";
import { supabase, VENUE_NAMES } from "./supabaseClient.js";
import { mapWithConcurrency } from "./scrapeJobs/concurrency.js";
import { upsertWithOptionalColumns } from "./optionalColumns.js";
import { upsertChangedRows } from "./unchangedRows.js";
import { isScrapeSchemaMissingError } from "./scrapeJobs/schemaErrors.js";
import {
  DAILY_TABLE,
  TABLE_EXPECTED_GRADES,
  buildDailyRows,
  buildSeriesPointRows,
  buildVenueGrades,
  buildVenueLastRaces,
  dailySummary,
  isTableExpected,
  judgeVenue,
  logDailyVenueNotes,
  logDailyWrite,
  selectDailyVenues,
  summarizeVenueResults,
} from "./pointRankJobParts.js";
import { fetchPointRank } from "./pointRankFetch.js";

/**
 * マイグレーション159（早見の列、BOA-784）。未適用の DB では、この列を除いて他の列を書き続ける
 */
const NEXT_RACE_COLUMN_GROUPS = {
  "マイグレーション159（早見の列）": [
    "next_race_1",
    "next_race_2",
    "next_series_day",
  ],
};

/** 表が複数ある節の表ごとの行（マイグレーション225） */
const BY_TABLE = "racer_series_points_by_table";

/** 表ごとの行（pointRankFetch の parseTablesByLabel）→ racer_series_points_by_table の行。同じ選手が2つの表に出ても1行に絞らない（表の名がキーに入る） */
function buildByTableRows(tables, context) {
  return (tables ?? []).flatMap((t) =>
    buildSeriesPointRows(t.rows, context).map((row) => ({ ...row, table_label: t.tableLabel, table_order: t.tableOrder })),
  );
}

/**
 * 表が複数ある節（グランプリ・チャレンジカップ）の表ごとの行を、racer_series_points とは別の文で書く。
 * 表が無い（225 の適用前）ときは書かずに tableMissing を返す。ほかの失敗は error（呼び出し元が failures に足す。racer_series_points は止めない）
 * @returns {Promise<{written: number, tableMissing: boolean, error: string|null}>}
 */
async function writeByTableRows(client, byTableRows, scrapedAt) {
  if (byTableRows.length === 0) return { written: 0, tableMissing: false, error: null };
  const { error } = await upsertWithOptionalColumns(
    client,
    BY_TABLE,
    byTableRows.map((row) => ({ ...row, scraped_at: scrapedAt })),
    { onConflict: "venue_code,meet_start_date,table_label,racer_id", optionalColumnGroups: NEXT_RACE_COLUMN_GROUPS },
  );
  if (error && isScrapeSchemaMissingError(error.cause ?? error, [BY_TABLE]))
    return { written: 0, tableMissing: true, error: null };
  if (error) return { written: 0, tableMissing: false, error: `${BY_TABLE} 書き込みエラー: ${error.message}` };
  return { written: byTableRows.length, tableMissing: false, error: null };
}

/**
 * 表が複数ある節（グランプリのトライアル２nd・１st・シリーズ戦）の表ごとの行を書き、結果をログに出す。
 * racer_series_points・写しの成否に依らず書き、失敗は failures に足す（run の長さを線の内に保つため分けた）
 */
async function writeAndLogByTable(client, results, scrapedAt, failures) {
  const byTable = await writeByTableRows(client, results.flatMap((r) => r.byTableRows ?? []), scrapedAt);
  if (byTable.error) failures.push(byTable.error);
  else if (byTable.tableMissing) console.log(`➖ ${BY_TABLE}: 表が無い（マイグレーション225の適用前）。書かない`);
  else if (byTable.written > 0) console.log(`💾 ${BY_TABLE}: ${byTable.written}件`);
  return byTable;
}

/**
 * 日ごとの写しを、値が変わった行と新しい行だけ書く。
 * 表が無い（マイグレーション192の適用前）ときは、書かずに tableMissing を返す（racer_series_points は書き続ける）。
 * それ以外の読み書きの失敗は error を返す（呼び出し元が実行の失敗にする）
 * @returns {Promise<{written: number, unchanged: number, tableMissing: boolean, error: string|null}>}
 */
async function writeDailyRows(client, dailyRows) {
  if (dailyRows.length === 0)
    return { written: 0, unchanged: 0, tableMissing: false, error: null };
  const { written, skipped, error } = await upsertChangedRows(
    client,
    DAILY_TABLE,
    dailyRows,
    {
      onConflict: "snapshot_date,venue_code,racer_id",
      keyColumns: ["snapshot_date", "venue_code", "racer_id"],
      // scraped_at は毎回変わる。比較から外し、値が変わった行にだけ新しい時刻を載せる
      ignoreColumns: ["scraped_at"],
      chunkColumn: "snapshot_date",
      // 1日の行は SG/G1 の会場数×約52行。上限の1000行ちょうどで返ったら、切れた疑いとして書かずに止める
      fullPageRows: 1000,
      failOnFetchError: true,
      label: DAILY_TABLE,
    },
  );
  // 包み直したメッセージには表の名前が必ず入るので、元のエラー（cause）で判定する（別の表の不在と取り違えない）
  if (
    error &&
    isScrapeSchemaMissingError(error.cause ?? error, [DAILY_TABLE])
  ) {
    return { written: 0, unchanged: 0, tableMissing: true, error: null };
  }
  if (error)
    return {
      // バッチの途中で失敗したときも、書けた件数は残す
      written,
      unchanged: skipped,
      tableMissing: false,
      error: `${DAILY_TABLE} 書き込みエラー: ${error.message}`,
    };
  return { written, unchanged: skipped, tableMissing: false, error: null };
}

/** GitHub Actionsのschedule遅延の許容時間（実測約4時間+余裕） */
const SCHEDULE_DELAY_TOLERANCE_HOURS = 6;

/**
 * 既定の対象日（YYYY-MM-DD）。「now - 遅延許容時間」のJST日付。
 * 22:00 JST起動なら当日、00:00〜06:00 JSTの遅延起動なら前日になる
 */
function resolveTargetDate(now = new Date()) {
  const shifted = new Date(
    now.getTime() - SCHEDULE_DELAY_TOLERANCE_HOURS * 60 * 60 * 1000,
  );
  const jst = new Date(shifted.getTime() + 9 * 60 * 60 * 1000);
  return jst.toISOString().split("T")[0];
}

/** 表の存在が期待される会場か（表が無ければ異常とみなす条件） */
/**
 * 対象日に開催中の会場コードとレースグレード、中止でないレースの最後の番号を取得
 * @returns {Promise<{venueGrades: Map<number, string|null>, lastRaces: Map<number, number>}>}
 */
async function getActiveVenueGrades(date, client = supabase) {
  const { data, error } = await client
    .from("races")
    .select("race_id, race_grade, cancellation_status")
    .like("race_id", `${date}%`);
  if (error) {
    throw new Error(`開催会場一覧の取得エラー: ${error.message}`);
  }
  return {
    venueGrades: buildVenueGrades(data || []),
    lastRaces: buildVenueLastRaces(data || []),
  };
}

/**
 * 対象日・会場の series_day を race_conditions から取得する
 * @returns {Promise<number|null>} 未取得（行なし・全レースNULL）は null
 */
async function getSeriesDay(date, venueCode, client = supabase) {
  const jcd = String(venueCode).padStart(2, "0");
  const { data, error } = await client
    .from("race_conditions")
    .select("race_id, series_day")
    .like("race_id", `${date}-${jcd}-%`)
    .not("series_day", "is", null)
    .order("race_id")
    .limit(1);
  if (error) {
    throw new Error(
      `${VENUE_NAMES[venueCode]} series_day取得エラー: ${error.message}`,
    );
  }
  return data && data.length > 0 ? data[0].series_day : null;
}

/**
 * 得点率更新処理
 * @param {string} [date] - YYYY-MM-DD（省略時はresolveTargetDate()）
 * @param {Object} [options] 省略時は従来どおり（GitHub Actions・CLI。逐次・会場間1秒待機・global fetch・module の supabase）
 * @param {import("@supabase/supabase-js").SupabaseClient} [options.client] Supabase（Vercel: 共通ラッパの ctx.client）
 * @param {typeof fetch} [options.fetchImpl] 取得（Vercel: politeFetch）
 * @param {number} [options.attempts] 会場1件の取得の試行回数（既定2。Vercelは politeFetch が再試行するため1）
 * @param {number} [options.concurrency] 会場の同時取得数（既定1）
 * @param {number} [options.venueDelayMs] 会場ごとの待機（既定1000。同時取得のとき、各実行の会場の後に入る）
 * @param {boolean} [options.dryRun] true なら取得・解析までで、DBへ書かない（Vercel の shadow）
 * @param {() => boolean} [options.shouldStop] true を返したら、以降の会場に着手しない（ソフトデッドライン）
 * @returns {Promise<{updated: boolean, count: number, expectedVenues: number,
 *   writtenVenues: number, failures: string[], rowsParsed: number, venues: Array<Object>,
 *   venuesNotAttempted: number[]}>}
 *   expectedVenues: 表があるはずの会場数（SG/G1の4日目以降）。
 *   failuresが空でなければ呼び出し元は失敗扱いにすること。
 *   venuesNotAttempted が空でなければ、ソフトデッドラインで着手しなかった会場がある
 */
/** run の引数の既定 */
function runOptions({
  client = supabase,
  fetchImpl = fetch,
  attempts = 2,
  concurrency = 1,
  venueDelayMs = 1000,
  dryRun = false,
  shouldStop = () => false,
}) {
  return {
    client,
    fetchImpl,
    attempts,
    concurrency,
    venueDelayMs,
    dryRun,
    shouldStop,
  };
}

/** 会場ごとの処理（取得・series_day・判定・行の組み立て）。失敗は投げず failure で返す */
async function processVenue(
  venueCode,
  { targetDate, venueGrades, client, fetchImpl, attempts },
) {
  const name = VENUE_NAMES[venueCode];
  const raceGrade = venueGrades.get(venueCode) ?? null;
  const fetched = await fetchPointRank(targetDate, venueCode, {
    fetchImpl,
    attempts,
  });
  // series_dayは、meet_start_dateの算出（表あり）か表の要否判定（SG/G1）にだけ要る。
  // 一般戦で表なしの会場のためにDBを引かない
  let seriesDay = null;
  if (fetched.kind === "table" || TABLE_EXPECTED_GRADES.includes(raceGrade)) {
    try {
      seriesDay = await getSeriesDay(targetDate, venueCode, client);
    } catch (err) {
      // 他会場の取得済みデータを捨てないよう、失敗として記録して続行する
      console.error(`  ❌ ${name}: ${err.message}`);
      return { venueCode, failure: `${name}: ${err.message}`, rows: [] };
    }
  }
  const expected = isTableExpected(raceGrade, seriesDay);

  const verdict = judgeVenue({ raceGrade, seriesDay, fetched });
  if (verdict.failure) {
    console.error(`  ❌ ${name}: ${verdict.failure}`);
    return {
      venueCode,
      expected,
      raceGrade,
      seriesDay,
      failure: `${name}(${raceGrade}, ${seriesDay ?? "?"}日目): ${verdict.failure}`,
      rows: [],
    };
  }
  if (!verdict.write) {
    console.log(
      `  ➖ ${name}(${raceGrade}, ${seriesDay ?? "?"}日目): ${verdict.note}`,
    );
    return { venueCode, expected, raceGrade, seriesDay, rows: [] };
  }
  const meetStartDate = addDaysToDateString(targetDate, -(seriesDay - 1));
  const rows = buildSeriesPointRows(fetched.rows, {
    venueCode,
    meetStartDate,
    raceGrade,
  });
  const byTableRows = buildByTableRows(fetched.tables, { venueCode, meetStartDate, raceGrade });
  // 早見の書式が想定と違う（空欄でないのに番号を読めない）行。書き込みは止めず、報告に出す（BOA-784）
  const nextRaceUnreadable = fetched.rows.filter(
    (r) => r.nextRaceUnreadable,
  ).length;
  const nextRaceRows = rows.filter((r) => r.next_race_1 != null).length;
  console.log(
    `  ✅ ${name}: ${rows.length}名（開催初日${meetStartDate}、早見あり${nextRaceRows}名${nextRaceUnreadable > 0 ? `、⚠️ 早見を読めない${nextRaceUnreadable}名` : ""}）`,
  );
  return {
    venueCode,
    expected,
    raceGrade,
    seriesDay,
    meetStartDate,
    asOf: fetched.asOf ?? null,
    rows,
    byTableRows,
    nextRaceRows,
    nextRaceUnreadable,
  };
}

export async function run(date, options = {}) {
  const {
    client,
    fetchImpl,
    attempts,
    concurrency,
    venueDelayMs,
    dryRun,
    shouldStop,
  } = runOptions(options);
  const targetDate = date || resolveTargetDate();
  const failures = [];
  const { venueGrades, lastRaces } = await getActiveVenueGrades(
    targetDate,
    client,
  );
  if (venueGrades.size === 0) {
    failures.push(
      `${targetDate}: 開催会場が0件（racesテーブル未生成、または対象日の誤りの疑い）`,
    );
    return {
      updated: false,
      count: 0,
      expectedVenues: 0,
      writtenVenues: 0,
      failures,
      rowsParsed: 0,
      venues: [],
      venuesNotAttempted: [],
    };
  }

  // 会場ごとの処理（取得・series_day・判定）。結果は会場コード順に集計する
  const ctx = { targetDate, venueGrades, client, fetchImpl, attempts };
  const venueCodes = [...venueGrades.keys()].sort((a, b) => a - b);
  const results = await mapWithConcurrency(
    venueCodes,
    concurrency,
    async (venueCode) => {
      if (shouldStop()) return { venueCode, notAttempted: true, rows: [] };
      const result = await processVenue(venueCode, ctx);
      // 会場間の待機（サーバー負荷配慮）
      if (venueDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, venueDelayMs));
      }
      return result;
    },
  );
  const { rows, summary } = summarizeVenueResults(results, failures);

  if (rows.length === 0) {
    // 表が無いのが正常な日（一般戦・序盤のみ）はここに来る。異常はfailuresに入っている
    console.log("📭 得点率: 書き込みデータなし");
    return { updated: false, count: 0, ...summary };
  }

  if (dryRun) {
    console.log(
      `🧪 dry-run: racer_series_points ${rows.length}件（書き込みなし）`,
    );
    return { updated: false, count: 0, ...summary };
  }

  // scraped_at は DEFAULT now() だが、DEFAULT は INSERT のときしか効かない。開催期間中は同じ行を
  // 毎日更新するため、載せないと初回挿入時の値が残り続ける（BOA-463）
  const scrapedAt = new Date().toISOString();
  const { error } = await upsertWithOptionalColumns(
    client,
    "racer_series_points",
    rows.map((row) => ({ ...row, scraped_at: scrapedAt })),
    {
      onConflict: "venue_code,meet_start_date,racer_id",
      optionalColumnGroups: NEXT_RACE_COLUMN_GROUPS,
    },
  );
  if (error)
    failures.push(`racer_series_points 書き込みエラー: ${error.message}`);
  else console.log(`💾 racer_series_points: ${rows.length}件`);

  // racer_series_points の書き込みに失敗しても、写しは書く（その日の値は後から取り直せない）
  const dailyVenues = selectDailyVenues(
    results.filter((r) => !r.notAttempted && r.rows.length > 0),
    lastRaces,
  );
  failures.push(...dailyVenues.failures);
  logDailyVenueNotes(dailyVenues);
  const daily = await writeDailyRows(
    client,
    buildDailyRows(targetDate, dailyVenues.write, scrapedAt),
  );
  if (daily.error) failures.push(daily.error);
  else logDailyWrite(daily);
  return {
    updated: !error,
    count: error ? 0 : rows.length,
    ...summary,
    daily: dailySummary(daily, dailyVenues),
    byTable: await writeAndLogByTable(client, results, scrapedAt, failures),
  };
}

export {
  buildByTableRows,
  writeByTableRows,
  writeDailyRows,
  resolveTargetDate,
  getActiveVenueGrades,
  getSeriesDay,
};
