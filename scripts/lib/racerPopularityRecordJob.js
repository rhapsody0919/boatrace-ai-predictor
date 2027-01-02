/**
 * 「人気と実際の勝ち数」の日ごとの数（racer_popularity_daily・racer_popularity_days、マイグレーション 246）を数えて書く。
 * 案: docs/design/racer-popularity-record/db-draft.md「書き手」。外部サイトへの通信は無い（DB の読み書きだけ）
 * - 数える日: 初日〜昨日で行が無いか rule_version が違う日を古い順に14日まで ＋ 数え終えた日の直近7日
 * - 1日ずつ選手の行を書き、その後に日の行を書く。失敗した日で止め、後の日へ進まない
 * - 1レースも数えられない日は judgeEmptyDay が分ける（良い数を0で上書きしない・恒久の欠け1日で止まらない）
 * - live の回の後で、最後に数えた日が2日以上前なら last_report.alerts に出す（画面の期間の終わりが黙って止まらないように）
 */
import { POPULARITY_FIRST_DATE } from "../../src/pure/racerPopularityPeriod.js";
import { fetchAll } from "./supabaseClient.js";
import { diffRows, NUMERIC_SCALES, upsertChangedRows } from "./unchangedRows.js";
import { addDaysIso } from "../../src/pure/racerHistoryWindow.js";
import { POPULARITY_RULE_VERSION, racePopularityRecord, sumByRacer } from "../../src/pure/racerPopularityRecord.js";

export const FIRST_DATE = POPULARITY_FIRST_DATE;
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
  readCounted: (client) =>
    fetchAll("racer_popularity_days", "race_date,rule_version,races", (q) => q.order("race_date"), { client }),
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
  // 選手の行は1日で1000行を超えうるので、range の輪で全部読む（比較の読みが切れる upsertChangedRows は使わない）
  readDayRows: (client, date) =>
    fetchAll("racer_popularity_daily", "racer_id,race_date,runs,wins,top3,win_exp,top3_exp",
      (q) => q.eq("race_date", date).order("racer_id"), { client }),
  writeRows: async (client, rows) => {
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await client.from("racer_popularity_daily")
        .upsert(rows.slice(i, i + 500), { onConflict: "racer_id,race_date" });
      if (error) throw new Error(`racer_popularity_daily の書き込みが失敗: ${error.message}`);
    }
  },
  upsert: upsertChangedRows,
};

async function writeDay({ client, date, day, dryRun, computedAt, io }) {
  // 数え直しで走が無くなった選手の行は、削除せず 0 で上書きする
  const now = new Set(day.rows.map((r) => r.racer_id));
  const existing = await io.readDayRows(client, date);
  const zeros = existing
    .filter((r) => !now.has(r.racer_id))
    .map((r) => ({ racer_id: r.racer_id, race_date: date, runs: 0, wins: 0, top3: 0, win_exp: 0, top3_exp: 0 }));
  const { toWrite } = diffRows(existing, [...day.rows, ...zeros], {
    keyColumns: ["racer_id", "race_date"], ignoreColumns: [], scales: NUMERIC_SCALES.racer_popularity_daily,
    timestampColumns: [], writeMissing: true,
  });
  if (!dryRun && toWrite.length > 0) await io.writeRows(client, toWrite);
  const dayRow = {
    race_date: date, races: day.races, excluded: day.excluded,
    rule_version: POPULARITY_RULE_VERSION, computed_at: computedAt,
  };
  const res = await io.upsert(client, "racer_popularity_days", [dayRow], {
    onConflict: "race_date", keyColumns: ["race_date"], label: "racer_popularity_days", chunkColumn: "race_date",
    failOnFetchError: true, ignoreColumns: ["computed_at"], dryRun,
  });
  if (res.error) throw new Error(`racer_popularity_days の書き込みが失敗（${date}）: ${res.error.message ?? res.error}`);
  return (dryRun ? 0 : toWrite.length) + res.written;
}

/**
 * 1レースも数えられない日の扱い。"wait"＝書かずに次の回へ、"write"＝0のまま書く、"alert"＝0で書いて知らせる。
 * 読みの異常が疑われるときは例外（前に1レース以上あった日・同じ回のどの日も数えられない）
 */
async function judgeEmptyDay({ date, today, priorRaces, anyCounted }) {
  if (priorRaces > 0) throw new Error(`${date}: 前は${priorRaces}レース数えた日が0レース（読みの異常。上書きしない）`);
  if (priorRaces === 0) return "write";
  if (date >= addDaysIso(today, -1)) return "wait";
  if (!(await anyCounted())) throw new Error(`${date}: 0レースで、この回のどの日も数えられない（読めていない表がある疑い）`);
  return "alert";
}

function addToReport(report, date, day) {
  report.days.push(date);
  report.races += day.races;
  for (const [k, v] of Object.entries(day.excluded)) report.excluded[k] = (report.excluded[k] ?? 0) + v;
  if (day.excluded.no_odds) report.noOddsDates.push(date);
}

/** 監視が知らせる alerts。0レースで記録した日と、最後に数えた日が2日以上前（1日も数えていないときは、失敗の知らせに任せる） */
function reportAlerts(countedDates, today, emptyDates) {
  const alerts = [];
  if (emptyDates.length > 0) {
    alerts.push({ key: "empty_day", text: `1レースも数えられず0で記録した日: ${emptyDates.join(", ")}` });
  }
  const latest = [...countedDates].sort().at(-1);
  if (latest && latest <= addDaysIso(today, -2)) {
    alerts.push({ key: "stale", text: `最後に数えた日が ${latest}（2日以上前）。画面の期間の終わりが止まる` });
  }
  return alerts.length > 0 ? { alerts } : {};
}

/**
 * @param {{client: object, today: string, dryRun: boolean, now?: Date, shouldStop?: () => boolean,
 *   io?: typeof POPULARITY_DB_IO}} opts
 */
export async function runRacerPopularityRecordJob({
  client, today, dryRun, now = new Date(), shouldStop = () => false, io = POPULARITY_DB_IO,
}) {
  const report = { ruleVersion: POPULARITY_RULE_VERSION, days: [], races: 0, written: 0, excluded: {}, noOddsDates: [] };
  const emptyDates = [];
  const cache = new Map();
  const countOf = async (date) => {
    if (!cache.has(date)) cache.set(date, countDay(date, await io.readDay(client, date)));
    return cache.get(date);
  };
  const startedAt = Date.now();
  try {
    const known = await io.readCounted(client);
    const counted = known.filter((r) => r.rule_version === POPULARITY_RULE_VERSION).map((r) => r.race_date);
    const priorRaces = new Map(known.map((r) => [r.race_date, r.races]));
    const { dates, left } = pickDates({ today, counted });
    const anyCounted = async () => {
      for (const date of dates) if ((await countOf(date)).races > 0) return true;
      return false;
    };
    let incomplete = left > 0;
    for (const date of dates) {
      if (shouldStop()) {
        incomplete = true;
        break;
      }
      const day = await countOf(date);
      const verdict = day.races > 0 ? "write" : await judgeEmptyDay({ date, today, priorRaces: priorRaces.get(date), anyCounted });
      if (verdict === "wait") {
        incomplete = true;
        continue;
      }
      if (verdict === "alert") emptyDates.push(date);
      report.written += await writeDay({ client, date, day, dryRun, computedAt: now.toISOString(), io });
      addToReport(report, date, day);
    }
    report.ms = Date.now() - startedAt;
    if (!dryRun) Object.assign(report, reportAlerts([...counted, ...report.days], today, emptyDates));
    return { outcome: "ok", incomplete, rowsWritten: report.written, report };
  } catch (e) {
    // 共通ラッパは run の throw を失敗の記録に載せないので、outcome: "error" にして残す
    return { outcome: "error", error: e.message, report };
  }
}
