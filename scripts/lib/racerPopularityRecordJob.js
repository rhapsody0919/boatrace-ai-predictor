/**
 * 「人気と実際の勝ち数」の日ごとの数（racer_popularity_daily・racer_popularity_days、マイグレーション 246）を数えて書く。
 * 案: docs/design/racer-popularity-record/db-draft.md「書き手」。外部サイトへの通信は無い（DB の読み書きだけ）
 * - 数える日: 初日〜昨日で行が無いか rule_version が違う日を古い順に14日まで ＋ 数え終えた日の直近7日
 * - 1日ずつ選手の行を書き、その後に日の行を書く。失敗した日で止め、後の日へ進まない
 * - live の回の後で、最後に数えた日が2日以上前なら last_report.alerts に出す（画面の期間の終わりが黙って止まらないように）
 */
import { fetchAll } from "./supabaseClient.js";
import { upsertChangedRows } from "./unchangedRows.js";
import { addDaysIso } from "../../src/pure/racerHistoryWindow.js";
import { POPULARITY_RULE_VERSION, racePopularityRecord, sumByRacer } from "../../src/pure/racerPopularityRecord.js";

export const FIRST_DATE = "2026-09-29";
export const MAX_DAYS = 365;
const CATCH_UP_DAYS = 14;
const RECOUNT_DAYS = 7;

/** その回に数える日（古い順）と、今回で数え切れずに残る日の数 */
export function pickDates({ today, counted }) {
  const yearAgo = addDaysIso(today, -MAX_DAYS);
  const all = [];
  for (let d = yearAgo > FIRST_DATE ? yearAgo : FIRST_DATE; d < today; d = addDaysIso(d, 1)) all.push(d);
  const done = new Set(counted);
  const missing = all.filter((d) => !done.has(d));
  const dates = [...all.filter((d) => done.has(d)).slice(-RECOUNT_DAYS), ...missing.slice(0, CATCH_UP_DAYS)].sort();
  return { dates, left: Math.max(0, missing.length - CATCH_UP_DAYS) };
}

/** 1日分の読みから、選手の行と日の行の中身を作る */
export function countDay(date, { odds, results, entries, timings }) {
  const oddsBy = new Map(odds.map((r) => [r.race_id, r.trifecta_all]));
  const resultBy = new Map(results.map((r) => [r.race_id, r]));
  const racerBy = new Map(entries.map((r) => [`${r.race_id}|${r.boat_number}`, r.racer_id]));
  const excluded = {};
  const runs = [];
  let races = 0;
  for (const raceId of new Set(entries.map((r) => r.race_id))) {
    const result = resultBy.get(raceId) ?? null;
    const unplacedBoats = timings
      .filter((t) => t.race_id === raceId && t.finish_mark && !/^[1-6]$/.test(t.finish_mark))
      .map((t) => t.boat_number);
    const counted = racePopularityRecord({
      trifecta: oddsBy.get(raceId) ?? null,
      result,
      excludedBoats: result?.refund_boats ?? [],
      unplacedBoats,
    });
    if (counted.skip) {
      excluded[counted.skip] = (excluded[counted.skip] ?? 0) + 1;
      continue;
    }
    races += 1;
    for (const { boat, ...n } of counted.boats) {
      const racerId = racerBy.get(`${raceId}|${boat}`);
      if (racerId) runs.push({ racerId, ...n });
    }
  }
  const round4 = (v) => Math.round(v * 1e4) / 1e4;
  const rows = [...sumByRacer(runs)].map(([racerId, s]) => ({
    racer_id: racerId, race_date: date, runs: s.runs, wins: s.wins, top3: s.top3,
    win_exp: round4(s.winExp), top3_exp: round4(s.top3Exp),
  }));
  return { rows, races, excluded };
}

const dayRange = (q, date) => q.gte("race_id", date).lt("race_id", `${date}-99`);

/** DB の読みと書き（試験は差し替える） */
export const POPULARITY_DB_IO = {
  readCounted: async (client) =>
    (await fetchAll("racer_popularity_days", "race_date,rule_version", (q) => q.order("race_date"), { client }))
      .filter((r) => r.rule_version === POPULARITY_RULE_VERSION)
      .map((r) => r.race_date),
  readDay: async (client, date) => {
    const read = (table, columns, order) =>
      fetchAll(table, columns, (q) => order.reduce((acc, c) => acc.order(c), dayRange(q, date)), { client });
    const [odds, results, entries, timings] = await Promise.all([
      read("race_odds_final", "race_id,trifecta_all", ["race_id"]),
      read("race_results", "race_id,rank1,rank2,rank3,race_status,refund_boats", ["race_id"]),
      read("race_entries", "race_id,boat_number,racer_id", ["race_id", "boat_number"]),
      read("race_start_timings", "race_id,boat_number,finish_mark", ["race_id", "boat_number"]),
    ]);
    return { odds, results, entries, timings };
  },
  readDayRacerIds: async (client, date) =>
    (await fetchAll("racer_popularity_daily", "racer_id", (q) => q.eq("race_date", date).order("racer_id"), { client }))
      .map((r) => r.racer_id),
  upsert: upsertChangedRows,
};

async function writeDay({ client, date, day, dryRun, computedAt, io }) {
  // 数え直しで走が無くなった選手の行は、削除せず 0 で上書きする
  const now = new Set(day.rows.map((r) => r.racer_id));
  const zeros = (await io.readDayRacerIds(client, date))
    .filter((id) => !now.has(id))
    .map((id) => ({ racer_id: id, race_date: date, runs: 0, wins: 0, top3: 0, win_exp: 0, top3_exp: 0 }));
  const write = async (table, rows, keyColumns, extra = {}) => {
    const res = await io.upsert(client, table, rows, {
      onConflict: keyColumns.join(","), keyColumns, label: table, chunkColumn: "race_date", chunkSize: 1,
      fullPageRows: 1000, failOnFetchError: true, dryRun, ...extra,
    });
    if (res.error) throw new Error(`${table} の書き込みが失敗（${date}）: ${res.error.message ?? res.error}`);
    return res.written;
  };
  const written = await write("racer_popularity_daily", [...day.rows, ...zeros], ["racer_id", "race_date"]);
  const dayRow = {
    race_date: date, races: day.races, excluded: day.excluded,
    rule_version: POPULARITY_RULE_VERSION, computed_at: computedAt,
  };
  return written + (await write("racer_popularity_days", [dayRow], ["race_date"], { ignoreColumns: ["computed_at"] }));
}

/** 最後に数えた日が2日以上前なら、監視が知らせる alerts を返す（1日も数えていないときは、失敗の知らせに任せる） */
function staleAlert(countedDates, today) {
  const latest = [...countedDates].sort().at(-1);
  if (!latest || latest > addDaysIso(today, -2)) return {};
  return { alerts: [{ key: "stale", text: `最後に数えた日が ${latest}（2日以上前）。画面の期間の終わりが止まる` }] };
}

/**
 * @param {{client: object, today: string, dryRun: boolean, now?: Date, shouldStop?: () => boolean,
 *   io?: typeof POPULARITY_DB_IO}} opts
 */
export async function runRacerPopularityRecordJob({
  client, today, dryRun, now = new Date(), shouldStop = () => false, io = POPULARITY_DB_IO,
}) {
  const report = { ruleVersion: POPULARITY_RULE_VERSION, days: [], races: 0, written: 0, excluded: {}, noOddsDates: [] };
  const startedAt = Date.now();
  try {
    const counted = await io.readCounted(client);
    const { dates, left } = pickDates({ today, counted });
    let stopped = false;
    for (const date of dates) {
      stopped = shouldStop();
      if (stopped) break;
      const day = countDay(date, await io.readDay(client, date));
      // 結果があるのにオッズが1つも無い日は、数え終えた日にしない
      if (day.races === 0 && day.excluded.no_odds) throw new Error(`${date}: 結果があるのに3連単の締切時オッズが1レースも無い`);
      report.written += await writeDay({ client, date, day, dryRun, computedAt: now.toISOString(), io });
      report.days.push(date);
      report.races += day.races;
      for (const [k, v] of Object.entries(day.excluded)) report.excluded[k] = (report.excluded[k] ?? 0) + v;
      if (day.excluded.no_odds) report.noOddsDates.push(date);
    }
    report.ms = Date.now() - startedAt;
    if (!dryRun) Object.assign(report, staleAlert([...counted, ...report.days], today));
    return { outcome: "ok", incomplete: stopped || left > 0, rowsWritten: report.written, report };
  } catch (e) {
    // 共通ラッパは run の throw を失敗の記録に載せないので、outcome: "error" にして残す
    return { outcome: "error", error: e.message, report };
  }
}
