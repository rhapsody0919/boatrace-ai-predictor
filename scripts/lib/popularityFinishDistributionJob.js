/**
 * 全国の「締切時の単勝の人気×枠番→着順」の数（popularity_finish_distribution、マイグレーション 220）を毎晩数え直す
 * （api/cron/popularity-finish-distribution.js）。窓 [今日−365, 昨日] を月ごとに分けて RPC compute_popularity_finish_distribution
 * （service_role だけ）を呼び、36マスに足して、主キー (scope, popularity, boat_number) で値の変わった行だけを書く。
 * 外部サイトへの通信は無い（DB の中の集計。ADR-0066 改訂1）。案と SQL: docs/design/popularity-finish/db-draft.md
 * 窓の全体で数えるので後の結果を含む。レース詳細では race_date > window_end のレースにだけ出す（ADR-0115）。
 */
import { upsertChangedRows } from "./unchangedRows.js";
import { addDaysIso, monthRanges } from "../../src/pure/racerHistoryWindow.js";

export const PF_TABLE = "popularity_finish_distribution";
export const PF_RPC = "compute_popularity_finish_distribution";
export const PF_SCOPE = "national";
export const PF_WINDOW_DAYS = 365;
// 数え方を変えたら上げる（db-draft.md の rule_version）
export const PF_RULE_VERSION = 1;

const COUNT_KEYS = ["boats", "first_count", "second_count", "third_count"];
// 同じオッズの艇は 1/ties（ties は1〜6）で数えるので、60倍すると整数になる。月の間は整数で足して丸めの誤差を出さない
const UNIT = 60;

/** JST の今日（YYYY-MM-DD） */
export function jstDate(now) {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * ADR-0115 決定2: window_end（= RPC に渡す p_to）は JST の昨日以前に限る。当日の終わったレースが数に入ると、
 * 当日のレースに自分の結果が混ざる。手動の実行でも同じ検査を通す
 * @returns {string|null} 違反の理由。問題なければ null
 */
export function windowEndViolation(windowEnd, now) {
  const today = jstDate(now);
  return windowEnd < today ? null : `window_end ${windowEnd} が JST の今日 ${today} 以後（昨日以前に限る、ADR-0115）`;
}

/**
 * 月ごとの RPC の行を36マスに足す。RPC に無いマスは0で埋める
 * @returns {{cells: Map<string, Object<string, number>>, races: number, excluded: Object<string, number>, firstDate: string|null}}
 */
export function sumCells(monthParts) {
  const cells = new Map();
  for (let p = 1; p <= 6; p++) {
    for (let b = 1; b <= 6; b++) cells.set(`${p}-${b}`, Object.fromEntries(COUNT_KEYS.map((k) => [k, 0])));
  }
  let races = 0;
  const excluded = {};
  let firstDate = null;
  for (const rows of monthParts) {
    if (rows.length === 0) continue;
    // races・excluded・first_date は月の中で全ての行に同じ値が入る（RPC の定義）
    races += Number(rows[0].races);
    for (const [k, v] of Object.entries(rows[0].excluded ?? {})) excluded[k] = (excluded[k] ?? 0) + Number(v);
    if (firstDate === null || rows[0].first_date < firstDate) firstDate = rows[0].first_date;
    for (const row of rows) {
      const key = `${Number(row.popularity)}-${Number(row.boat_number)}`;
      const cell = cells.get(key);
      if (!cell) throw new Error(`${PF_RPC} が想定外のマスを返した: ${key}`);
      for (const k of COUNT_KEYS) cell[k] += Math.round(Number(row[k] ?? 0) * UNIT);
    }
  }
  return { cells, races, excluded, firstDate };
}

/**
 * 表に書く36行。列は numeric(12,3) なので小数3桁にする。CHECK (first+second+third <= boats) を丸めで破らないよう、
 * 着順の数は切り捨て、艇の数は切り上げる（差は1マス 0.003 以下）
 */
export function buildRows({ cells, races, excluded }, { from, to, today }) {
  const down = (n) => Math.floor((n * 1000) / UNIT) / 1000;
  const up = (n) => Math.ceil((n * 1000) / UNIT) / 1000;
  const windowDays = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
  return [...cells].map(([key, c]) => {
    const [popularity, boatNumber] = key.split("-").map(Number);
    return {
      scope: PF_SCOPE,
      popularity,
      boat_number: boatNumber,
      boats: up(c.boats),
      first_count: down(c.first_count),
      second_count: down(c.second_count),
      third_count: down(c.third_count),
      excluded_races: excluded,
      races,
      window_start: from,
      window_end: to,
      window_days: windowDays,
      rule_version: PF_RULE_VERSION,
      last_updated: today,
    };
  });
}

/**
 * 窓を月ごとに RPC で数える。時間切れは {stopped}、RPC の失敗は {error} を返す（数えかけの合計は返さない）
 * @returns {Promise<{monthParts?: object[][], maxMonthMs?: number, stopped?: string, error?: string}>}
 */
export async function collectMonths(client, ranges, shouldStop) {
  const monthParts = [];
  let maxMonthMs = 0;
  const callMonth = async (pFrom, pTo) => {
    const t0 = Date.now();
    const { data, error } = await client.rpc(PF_RPC, { p_from: pFrom, p_to: pTo });
    maxMonthMs = Math.max(maxMonthMs, Date.now() - t0);
    if (error) throw new Error(`${PF_RPC}(${pFrom}〜${pTo}) が失敗: ${error.message ?? error}`);
    return data ?? [];
  };
  try {
    for (const [pFrom, pTo] of ranges) {
      // 途中で時間切れなら、数えかけの合計を書かない（補足の起動が窓の全部を数え直す）
      if (shouldStop()) return { stopped: pFrom };
      monthParts.push(await callMonth(pFrom, pTo));
    }
    // 数えた最初の月が月の途中から始まるとき（締切時のオッズは 2026-09-29 から）、その月の除いた数は月の初日から数えている。
    // window_start（= 最初に数えた日）と母数の期間をそろえるため、その月を最初に数えた日から数え直して差し替える
    const firstIdx = monthParts.findIndex((rows) => rows.length > 0);
    const firstDate = firstIdx >= 0 ? monthParts[firstIdx][0].first_date : null;
    if (firstDate && firstDate > ranges[firstIdx][0]) {
      if (shouldStop()) return { stopped: firstDate };
      monthParts[firstIdx] = await callMonth(firstDate, ranges[firstIdx][1]);
    }
  } catch (e) {
    // RPC の失敗だけをここで error にする（callMonth が投げる物だけ。種類で分けるための try）
    return { error: e.message };
  }
  return { monthParts, maxMonthMs };
}

/**
 * @param {{client: object, today: string, dryRun: boolean, now?: Date, shouldStop?: () => boolean,
 *   upsert?: typeof upsertChangedRows, log?: (s: string) => void}} opts
 */
export async function runPopularityFinishDistributionJob({
  client,
  today,
  dryRun,
  now = new Date(),
  shouldStop = () => false,
  upsert = upsertChangedRows,
  log = console.log,
}) {
  const to = addDaysIso(today, -1);
  const violation = windowEndViolation(to, now);
  if (violation) return { outcome: "error", error: violation };
  const from = addDaysIso(today, -PF_WINDOW_DAYS);
  const startedAt = Date.now();
  const got = await collectMonths(client, monthRanges(from, to), shouldStop);
  if (got.stopped) return { outcome: "ok", incomplete: true, rowsWritten: 0, report: { stoppedAt: got.stopped } };
  if (got.error) return { outcome: "error", error: got.error };
  const sums = sumCells(got.monthParts);
  // 期待は0でない（締切時のオッズは 2026-09-29 から毎日入る。0は取り込みか RPC の誤り）
  if (sums.races === 0) return { outcome: "error", error: `窓 ${from}〜${to} で6艇の単勝がそろったレースが0` };
  // window_start は実際に数えた最も古い日（締切時のオッズが窓の初めより後からしか無い間は、その日）
  const windowStart = sums.firstDate ?? from;
  const rows = buildRows(sums, { from: windowStart, to, today });
  const res = await upsert(client, PF_TABLE, rows, {
    onConflict: "scope,popularity,boat_number",
    keyColumns: ["scope", "popularity", "boat_number"],
    label: PF_TABLE,
    // 既定の race_id の列はこの表に無い（既存行の読み取りが失敗して全行を書く側に倒れ、毎回警告が出る）
    chunkColumn: "scope",
    dryRun,
  });
  if (res.error) return { outcome: "error", error: `${PF_TABLE} の書き込みが失敗: ${res.error.message ?? res.error}` };
  const excludedTotal = Object.values(sums.excluded).reduce((a, b) => a + b, 0);
  const report = {
    from: windowStart,
    to,
    months: got.monthParts.length,
    races: sums.races,
    excluded: sums.excluded,
    // 結果のあるレースのうち、6艇の単勝がそろって数えた割合
    oddsCompleteRate: Math.round((sums.races / (sums.races + excludedTotal)) * 1000) / 1000,
    rows: rows.length,
    written: res.written,
    ms: Date.now() - startedAt,
    // 1回の RPC が PostgREST の 8秒の打ち切りに近づいていないかを見る
    maxMonthMs: got.maxMonthMs,
  };
  log(`${PF_TABLE}: ${JSON.stringify(report)}`);
  // 共通ラッパの0件の関門は rowsParsed を見るので、数えたレースの数を入れる。値の変わらない日は書き込み0件が正常
  return { outcome: "ok", rowsWritten: res.written, rowsParsed: sums.races, rowsExpected: 1, report };
}
