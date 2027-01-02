/**
 * 5号艇・6号艇アラート（外枠が絡みやすいレース）の取得。docs/design/outer-boats-alert/plan.md §5。
 * 表 outer_alert_predictions・outer_alert_daily は朝の生成が書き（形は #4579 の db-draft）、締切の後は書き換えない。組み立ては src/pure/outerAlert.js。
 * 読み取りの失敗は投げる（「0件」と取り違えない）。新しい表は ADR-0116 の中継に無いので Supabase を直に読む。
 */
import { supabase } from "./supabaseClient.js";
import { fetchAllByIn, requireRows, withCache } from "./core.js";
import { isRaceCancelled } from "../utils/raceCancellation.js";
import { normalizeRacerName } from "../utils/digestMetrics.js";
import { isCountedResult } from "../pure/aiPredictionFavList.js";
import { alertBoatsOf } from "../pure/outerAlertBands.js";
import { venuePicksOf } from "../pure/todayAiPicks.js";
import { getJSTNow } from "../utils/dateUtils.js";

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

/**
 * 直前情報で欠場と分かった艇の行。読めなければ null（呼び手は一覧・札を出したままにし、失敗した結果を控えに残さない）
 */
export async function fetchAbsentRows(raceIds) {
  if (raceIds.length === 0) return [];
  try {
    const rows = await fetchAllByIn("exhibition_data", "race_id, boat_number, is_absent", "race_id", raceIds, { strict: true });
    return rows.filter((r) => r.is_absent === true);
  } catch (error) {
    console.error("欠場の情報を読み込めませんでした:", error);
    return null;
  }
}

/** 着順の Map（艇番→着。完走しなかった艇は Map に無い）。結果の行が無いレースは入れない */
export function finishMapOf(resultRows) {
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
    return { predictions, races: new Map(), absentRaceIds: new Set(), absentBoats: new Set(), absentFailed: false, entries: new Map(), finishByRace: new Map() };
  }
  const [raceRows, timingRows, entryRows, resultRows, exhibitionRows] = await Promise.all([
    fetchAllByIn("races", "race_id, venue_code, race_number, start_time, cancellation_status", "race_id", raceIds),
    fetchAllByIn("race_start_timings", "race_id, boat_number, finish_mark", "race_id", raceIds),
    fetchAllByIn("race_entries", "race_id, boat_number, player_name, grade", "race_id", raceIds),
    fetchAllByIn("race_results", "race_id, rank1, rank2, rank3, rank4, rank5, rank6", "race_id", raceIds),
    // 欠場の読みだけの失敗では一覧を消さない。画面は「欠場の情報を読み込めませんでした」を添える（null が失敗の印）
    fetchAllByIn("exhibition_data", "race_id, boat_number, is_absent", "race_id", raceIds).catch((error) => {
      console.error("欠場の情報を読み込めませんでした:", error);
      return null;
    }),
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
  // 締切の前に分かる欠場（直前情報の印）。結果の「欠」は締切の後にしか入らない
  const absentBoats = new Set((exhibitionRows ?? []).filter((r) => r.is_absent === true).map((r) => `${r.race_id}:${r.boat_number}`));
  return { predictions, races, absentRaceIds, absentBoats, absentFailed: exhibitionRows === null, entries: entryMapOf(entryRows), finishByRace };
}

/**
 * その日のアラートのある艇。byRace は [[race_id, [5, 6のうち帯のある艇]], …]（Map にしない: 下のキャッシュが JSON）、absentFailed は欠場を読めなかった印。レース詳細の札・一覧の行の札用に、予測の行だけを1回で読む
 * （行ごとに別の要求を飛ばさない）。AI予想タブの頭の札と同じ判定（alertBoatsOf）で、直前情報で欠場の艇は外す＝タブの中身と同じ艇に出る（中止は外さない）。
 * @param {string} date JST の YYYY-MM-DD
 */
export function getOuterAlertBoatsDay(date) {
  // 欠場を読めなかった時の札（欠場の艇にも付く）は、5分の控えに残さない
  let absentFailed = false;
  return withCache(
    `outer-alert-boats-day-v2-${date}`,
    async () => {
      // 帯のある行だけを .or で絞らず、その日の帯の列だけ読んで画面側で絞る（1日約200行・列は3つ。偽の Supabase の試験が .or を持たない）
      const { data } = await supabase
        .from("outer_alert_predictions")
        .select("race_id, alert5_band, alert6_band")
        .eq("race_date", date)
        .order("race_id");
      const rows = assertNotCut(data ?? [], `outer_alert_predictions(${date}, 帯)`);
      // withCache は localStorage に JSON で残し、リロード後は復元した値を返す。Map は JSON で壊れる（{} になる）ので、
      // 配列 [[race_id, 艇番の配列], …] で返し、Map にするのは呼び手（useOuterAlertDay）
      const alerted = rows.filter((r) => alertBoatsOf(r).length > 0);
      const absentRows = await fetchAbsentRows(alerted.map((r) => r.race_id));
      absentFailed = absentRows === null;
      const absent = new Set((absentRows ?? []).map((r) => `${r.race_id}:${r.boat_number}`));
      const byRace = alerted.flatMap((r) => {
        const boats = alertBoatsOf(r)
          .map((a) => a.boat)
          .filter((boat) => !absent.has(`${r.race_id}:${boat}`));
        return boats.length > 0 ? [[r.race_id, boats]] : [];
      });
      return { byRace, absentFailed };
    },
    5 * 60 * 1000,
    () => !absentFailed,
  );
}

/**
 * 「今日の AI予想」の材料（全レースの p_win と、レースの情報・欠場）。アラートの無いレースも含む。組み立ては src/pure/todayAiPicks.js
 * @param {string} date JST の YYYY-MM-DD
 */
export async function getAiPicksDay(date, { withFinish = false, venueCode = null } = {}) {
  // venueCode を渡すと、その会場のレースだけ読む（会場ページと、その HTML を描くサーバーが同じ読みを使う）
  let query = supabase.from("outer_alert_predictions").select("race_id, p_win").eq("race_date", date);
  if (venueCode != null) query = query.like("race_id", `${date}-${String(venueCode).padStart(2, "0")}-%`);
  const { data } = await query.order("race_id");
  const predictions = assertNotCut(requireRows(data, "outer_alert_predictions"), `outer_alert_predictions(${date}, p_win)`);
  const raceIds = predictions.map((p) => p.race_id);
  if (raceIds.length === 0) return { predictions, races: new Map(), absentRaceIds: new Set(), absentFailed: false };
  const resultSelect = withFinish ? "race_id, rank1, rank2, rank3, rank4, rank5, rank6, refund_boats" : "race_id, rank1";
  const [raceRows, timingRows, resultRows, absentRows] = await Promise.all([
    fetchAllByIn("races", "race_id, venue_code, race_number, start_time, cancellation_status", "race_id", raceIds, { strict: true }),
    fetchAllByIn("race_start_timings", "race_id, boat_number, finish_mark", "race_id", raceIds, { strict: true }),
    fetchAllByIn("race_results", resultSelect, "race_id", raceIds, { strict: true }),
    fetchAbsentRows(raceIds),
  ]);
  const finished = new Set(resultRows.filter((r) => r.rank1 != null).map((r) => r.race_id));
  const races = new Map(
    raceRows.map((r) => [
      r.race_id,
      {
        venue_code: r.venue_code,
        race_number: r.race_number,
        start_time: r.start_time,
        cancelled: isRaceCancelled({ cancellationStatus: r.cancellation_status, result: finished.has(r.race_id) ? { rank1: 1 } : null }),
      },
    ]),
  );
  // 欠場の艇がいるレースは外す。結果の「欠」は締切の後にしか入らないので、直前情報の印も足す
  const absentRaceIds = new Set([...timingRows.filter((t) => t.finish_mark === ABSENT_MARK), ...(absentRows ?? [])].map((t) => t.race_id));
  const absentFailed = absentRows === null;
  if (!withFinish) return { predictions, races, absentRaceIds, absentFailed };
  // 昨日の本命の着順用: 着順（艇番→着）と選手名。結果の確定したレースの分だけ
  // 朝の集計（outer_alert_daily.picks）と同じ条件で、返還のあるレース・1〜3着が揃わないレースは外す（母数をそろえる）
  const counted = resultRows.filter(isCountedResult);
  const entryRows = await fetchAllByIn("race_entries", "race_id, boat_number, player_name, grade", "race_id", counted.map((r) => r.race_id), { strict: true });
  // finishAllByRace は返還・3着欠けも含む（今日の注目の着の表示用。母数をそろえる必要が無い）
  return { predictions, races, absentRaceIds, absentFailed, finishByRace: finishMapOf(counted), finishAllByRace: finishMapOf(resultRows.filter((r) => r.rank1 != null)), entries: entryMapOf(entryRows) };
}

/**
 * 会場ページの AI の見込みの読み。鍵・引数・関数の定義はここ1つで、画面と、HTML を描くサーバーが同じ物を使う。
 * 引数は URL のパスと時刻からだけ決まり、出力は JSON にできる値だけ。欠場の判定は getAiPicksDay と同じ
 */
export const venuePicksRead = {
  args(pathname, now) {
    const found = /^\/venue\/(\d{1,2})(?:\/(\d{4}-\d{2}-\d{2}))?\/?$/.exec(pathname);
    return found ? { date: found[2] ?? getJSTNow(now).toISOString().slice(0, 10), venueCode: Number(found[1]) } : null;
  },
  key: ({ date, venueCode }) => `ai-picks-venue:${date}-${String(venueCode).padStart(2, "0")}`,
  async load({ date, venueCode }) {
    const day = await getAiPicksDay(date, { venueCode });
    return { ...venuePicksOf(day), absentFailed: day.absentFailed };
  },
};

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
        .select("race_date, boats, alerts, picks")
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
