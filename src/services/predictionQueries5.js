/**
 * 5号艇・6号艇アラート（外枠が絡みやすいレース）の取得。docs/design/outer-boats-alert/plan.md §5。
 * 表 outer_alert_predictions・outer_alert_daily は朝の生成が書き（形は #4579 の db-draft）、締切の後は書き換えない。組み立ては src/pure/outerAlert.js。
 * 読み取りの失敗は投げる（「0件」と取り違えない）。新しい表は ADR-0116 の中継に無いので Supabase を直に読む。
 */
import { supabase } from "./supabaseClient";
import { fetchAllByIn, withCache } from "./core.js";
import { isRaceCancelled } from "../utils/raceCancellation.js";
import { normalizeRacerName } from "../utils/digestMetrics.js";
import { getTodayJST } from "../utils/dateUtils.js";
import { addDaysIso } from "../pure/racerHistoryWindow.js";

// 1日のレースは全国で多くて約200R。1000行で黙って切れたら投げる
const DAY_ROW_CAP = 1000;
const ABSENT_MARK = "欠";

function assertNotCut(rows, what) {
  if (rows.length >= DAY_ROW_CAP) {
    throw new Error(`${what} が ${DAY_ROW_CAP} 行に届いた（切れている恐れ）`);
  }
  return rows;
}

/** その日の帯のある予測の行（アラートの無いレースは読まない） */
async function fetchAlertRows(date) {
  const { data } = await supabase
    .from("outer_alert_predictions")
    .select("race_id, racer_ids, alert5_band, alert6_band")
    .eq("race_date", date)
    .or("alert5_band.not.is.null,alert6_band.not.is.null")
    .order("race_id");
  return assertNotCut(data ?? [], `outer_alert_predictions(${date})`);
}

/** 着順の Map（艇番→着。完走しなかった艇は Map に無い）。結果の行が無いレースは入れない */
function finishMapOf(resultRows) {
  const byRace = new Map();
  for (const r of resultRows) {
    if (r.rank1 == null) continue;
    const m = new Map();
    for (let k = 1; k <= 6; k += 1) {
      const boat = r[`rank${k}`];
      if (boat != null) m.set(Number(boat), k);
    }
    byRace.set(r.race_id, m);
  }
  return byRace;
}

/**
 * その日のアラートの材料。races は race_id→レースの情報、entries は race_id→艇番→選手名・級。
 * @param {string} date JST の YYYY-MM-DD
 */
export async function getOuterAlertDay(date) {
  const predictions = await fetchAlertRows(date);
  const raceIds = predictions.map((p) => p.race_id);
  if (raceIds.length === 0) {
    return { predictions, races: new Map(), absentRaceIds: new Set(), entries: new Map(), finishByRace: new Map() };
  }
  const [raceRows, timingRows, entryRows, resultRows] = await Promise.all([
    fetchAllByIn("races", "race_id, venue_code, race_number, start_time, cancellation_status", "race_id", raceIds),
    fetchAllByIn("race_start_timings", "race_id, boat_number, finish_mark", "race_id", raceIds),
    fetchAllByIn("race_entries", "race_id, boat_number, player_name, grade", "race_id", raceIds),
    fetchAllByIn("race_results", "race_id, rank1, rank2, rank3, rank4, rank5, rank6", "race_id", raceIds),
  ]);
  const finishByRace = finishMapOf(resultRows);
  const races = new Map(
    raceRows.map((r) => [
      r.race_id,
      {
        venue_code: r.venue_code,
        race_number: r.race_number,
        start_time: r.start_time,
        cancelled: isRaceCancelled({
          cancellationStatus: r.cancellation_status,
          result: finishByRace.has(r.race_id) ? { rank1: 1 } : null,
        }),
      },
    ]),
  );
  const absentRaceIds = new Set(timingRows.filter((t) => t.finish_mark === ABSENT_MARK).map((t) => t.race_id));
  return { predictions, races, absentRaceIds, entries: entryMapOf(entryRows), finishByRace };
}

/** race_id→艇番→{name, grade}。名前の姓と名の間の空白（全角2つ等）は1つの全角にそろえる */
function entryMapOf(entryRows) {
  const entries = new Map();
  for (const e of entryRows) {
    if (!entries.has(e.race_id)) entries.set(e.race_id, new Map());
    entries.get(e.race_id).set(e.boat_number, { name: normalizeRacerName(e.player_name), grade: e.grade });
  }
  return entries;
}

/** 昨日の結果の行の選手名・級（outer_alert_daily.alerts は選手を持たない） */
export async function getOuterAlertEntries(raceIds) {
  if (raceIds.length === 0) return new Map();
  return entryMapOf(await fetchAllByIn("race_entries", "race_id, boat_number, player_name, grade", "race_id", raceIds));
}

/** 直近の前日の要約（新しい順に31行。summarizeRecent が30日分を使い、昨日の行の alerts が昨日の結果） */
export function getOuterAlertRecentDaily() {
  return withCache(
    "outer-alert-recent-daily",
    async () => {
      const { data } = await supabase
        .from("outer_alert_daily")
        .select("race_date, boats, alerts")
        .order("race_date", { ascending: false })
        .limit(31);
      return data ?? [];
    },
    30 * 60 * 1000,
  );
}

/**
 * AI予想タブの1レース分（spec FR-4、モック版15）。行が無いレース（朝の関門で止めた日・表がまだ空）は null。
 * 締切の後は書き換えない表なのでキャッシュしてよい（plan §5）。p_trifecta の扱いは src/pure/outerAlertTrifecta.js
 */
export function getOuterAlertRace(raceId) {
  return withCache(
    `outer-alert-race-${raceId}`,
    async () => {
      const { data } = await supabase
        .from("outer_alert_predictions")
        .select("race_id, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, p_trifecta, alert5_band, alert6_band, model_version")
        .eq("race_id", raceId)
        .maybeSingle();
      return data ?? null;
    },
    30 * 60 * 1000,
  );
}

/**
 * AI予想タブの新人の事実の1行の材料（rookie_daily、spec FR-4・オーナー決定 2026-12-10）。そのレースの日の新人の行だけ（多くて6行）。
 * 朝の生成が書く日ごとの表なので、行が無い新人は1行を出さない。組み立ては src/pure/outerAlertRookie.js
 * @param {string} raceDate JST の YYYY-MM-DD
 * @param {number[]} racerIds 新人の選手の登録番号
 */
export function getRookieDaily(raceDate, racerIds) {
  const ids = [...new Set(racerIds)].sort((a, b) => a - b);
  return withCache(
    `rookie-daily-${raceDate}-${ids.join(",")}`,
    async () => {
      const { data } = await supabase
        .from("rookie_daily")
        .select("racer_id, runs_before, monthly_top3")
        .eq("race_date", raceDate)
        .in("racer_id", ids);
      return data ?? [];
    },
    30 * 60 * 1000,
  );
}

/**
 * トップと /today の「今日走る新人」の材料（spec FR-2、plan §5）。rookie_daily の今日の行、そのレース、
 * 新人の艇（racer_id→race_id→艇番・名前・級）、新人全体の月ごとの3着内（直近の outer_alert_daily の1行）。
 * 組み立ては src/pure/outerAlertRookieToday.js。
 * @param {string} date JST の YYYY-MM-DD
 */
export async function getRookiesToday(date) {
  const [{ data: rookieRows }, { data: dailyRows }] = await Promise.all([
    supabase
      .from("rookie_daily")
      .select("racer_id, first_run_date, runs_before, monthly_top3, race_ids")
      .eq("race_date", date)
      .order("racer_id"),
    supabase
      .from("outer_alert_daily")
      .select("race_date, rookie_monthly_avg")
      .lt("race_date", date)
      .order("race_date", { ascending: false })
      .limit(1),
  ]);
  const rows = assertNotCut(rookieRows ?? [], `rookie_daily(${date})`);
  const monthlyAvg = dailyRows?.[0]?.rookie_monthly_avg ?? [];
  const raceIds = [...new Set(rows.flatMap((r) => r.race_ids))];
  if (raceIds.length === 0) return { rows, races: new Map(), entriesByRacer: new Map(), monthlyAvg, finishByRace: new Map() };
  const [raceRows, entryRows, resultRows] = await Promise.all([
    fetchAllByIn("races", "race_id, venue_code, race_number, start_time, cancellation_status", "race_id", raceIds),
    fetchAllByIn("race_entries", "race_id, boat_number, racer_id, player_name, grade", "race_id", raceIds),
    fetchAllByIn("race_results", "race_id, rank1, rank2, rank3, rank4, rank5, rank6", "race_id", raceIds),
  ]);
  const races = new Map(
    raceRows.map((r) => [
      r.race_id,
      {
        venue_code: r.venue_code,
        race_number: r.race_number,
        start_time: r.start_time,
        cancelled: isRaceCancelled({ cancellationStatus: r.cancellation_status, result: null }),
      },
    ]),
  );
  const rookieIds = new Set(rows.map((r) => r.racer_id));
  const entriesByRacer = new Map();
  for (const e of entryRows) {
    if (!rookieIds.has(e.racer_id)) continue;
    if (!entriesByRacer.has(e.racer_id)) entriesByRacer.set(e.racer_id, new Map());
    entriesByRacer.get(e.racer_id).set(e.race_id, { boat: e.boat_number, name: normalizeRacerName(e.player_name), grade: e.grade });
  }
  return { rows, races, entriesByRacer, monthlyAvg, finishByRace: finishMapOf(resultRows) };
}

/** 新人の札の窓と登録番号の下限。scripts/lib/rookieMilestones.js の ROOKIE_DAYS・ROOKIE_MIN と同じ（src から scripts は読めないので数だけ写す） */
const ROOKIE_BADGE_DAYS = 730;
const ROOKIE_BADGE_MIN_ID = 5069;

/**
 * 選手ページの新人の札: 新人（登録番号 > 5069 で、記録上のデビューから今日まで730日以内）か。
 * 定義は外枠の警報の正本（docs/design/outer-boats-alert、scripts/lib/rookieDaily.js の isRookieOn）と同じ。
 * デビューの日は、公式の期別成績（racer_period_stats、走数1以上）の最も古い期の始まりを近似に使い（デビューはその期の中なので、
 * 本当の日より最大で半年早い。札は最大で半年早く消える側にずれ、ベテランに出る側にはずれない）、期の成績がまだ無い選手（記録の始まり
 * 2025-12-03 以降にデビューした新人）は race_entries の最初の出走の日を使う。
 * run_facts の最初の走（警報の元）は anon で直に読めず（RLS で0行）、読める RPC get_racer_runs は全走を6艇つきで返して重いので、
 * 軽い RPC ができるまでこの近似を使う（取りまとめの確認 2026-12-17）。
 * @param {number|string} racerId 登録番号
 * @returns {Promise<boolean>}
 */
export function getIsRookie(racerId) {
  const id = Number(racerId);
  if (!Number.isInteger(id) || id <= ROOKIE_BADGE_MIN_ID) return Promise.resolve(false);
  const cutoff = addDaysIso(getTodayJST(), -ROOKIE_BADGE_DAYS);
  return withCache(
    `is-rookie-${id}-${cutoff}`,
    async () => {
      const [{ data: periods }, { data: entries }] = await Promise.all([
        supabase
          .from("racer_period_stats")
          .select("calc_from")
          .eq("racer_id", id)
          .gt("starts", 0)
          .order("calc_from", { ascending: true })
          .limit(1),
        supabase
          .from("race_entries")
          .select("race_id")
          .eq("racer_id", id)
          .order("race_id", { ascending: true })
          .limit(1),
      ]);
      const debut = periods?.[0]?.calc_from ?? entries?.[0]?.race_id?.slice(0, 10) ?? null;
      return debut !== null && debut >= cutoff;
    },
    30 * 60 * 1000,
  );
}
