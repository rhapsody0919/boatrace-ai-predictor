/**
 * 生の HTML の本文の材料の読み（docs/design/raw-html-body/design.md §4.4・§12.2、段2a）。
 * 画面の getAiPicksDay（src/services/predictionQueries5.js、withFinish なし）と同じ4表を anon キーの PostgREST で読み、
 * src/pure/todayAiPicks.js の listPicks に渡す形（predictions・races・absentRaceIds）にする。
 * - src/services は import.meta.env を読むので api からは import しない。読む表・列・中止と欠場の判定は画面と同じ
 * - 1000行で黙って切られないよう、race_id の `in` は塊に分ける。欠場は finish_mark が「欠」の行だけを取る（行数が小さい）
 * - 読めない・形が違うは throw（「予想0件」と取り違えない。呼び手が 200＋今の SPA にする）
 */
import { isCancellationConfirmed } from "../../scripts/lib/cancellationStatus.js";
import { GRADE_CONFIG } from "../../src/constants/gradeConfig.js";

const ABSENT_MARK = "欠"; // race_start_timings.finish_mark（画面の ABSENT_MARK と同じ）
const IN_CHUNK = 60; // URL の長さ（race_id は約14字）と1000行の上限の内側
const TIMEOUT_MS = 8_000;
const DAY_RACES_TIMEOUT_MS = 3_000; // 本文に足すための読み。短くして関数の maxDuration 15秒の内側に置く（anon の statement_timeout に合わせた目安）

export class PageHtmlFetchError extends Error {
  constructor(message) {
    super(message);
    this.name = "PageHtmlFetchError";
  }
}

const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** anon キーの PostgREST を読む関数。読めない・形が違うは throw */
function restReader({ date, env, fetchImpl, timeoutMs = TIMEOUT_MS }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new PageHtmlFetchError(`日付の形が違う: ${date}`);
  const base = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
  const key = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY;
  if (!base || !key) throw new PageHtmlFetchError("Supabase の URL か anon キーが無い");
  const rest = `${String(base).replace(/\/$/, "")}/rest/v1`;

  return async function getRows(path) {
    let res;
    try {
      res = await fetchImpl(`${rest}/${path}`, {
        headers: { apikey: key, Authorization: `Bearer ${key}`, accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new PageHtmlFetchError(`取得できない（${path.split("?")[0]}）: ${error?.message ?? error}`);
    }
    if (!res.ok) throw new PageHtmlFetchError(`HTTP ${res.status}（${path.split("?")[0]}）`);
    let rows;
    try {
      rows = await res.json(); // 受信中の時間切れ・壊れた JSON はここで出る
    } catch (error) {
      throw new PageHtmlFetchError(`読み切れない（${path.split("?")[0]}）: ${error?.message ?? error}`);
    }
    if (!Array.isArray(rows)) throw new PageHtmlFetchError(`配列でない（${path.split("?")[0]}）`);
    return rows;
  };
}

/**
 * その会場の今日の開催: "open"（レースがある）・"closed"（ほかの会場はあるのにこの会場は0件）・"unknown"（全場が0件＝取り込みの前か失敗。開催なしと言わない）
 * @param {{date: string, venueCode: number, env?: Record<string, string|undefined>, fetchImpl?: typeof fetch}} args
 */
export async function readVenueDay({ date, venueCode, env = process.env, fetchImpl = (...a) => fetch(...a) }) {
  const getRows = restReader({ date, env, fetchImpl });
  const rows = await getRows(`races?select=venue_code&race_id=like.${date}-*`);
  if (rows.length >= 1000) throw new PageHtmlFetchError("races が1000行に達した（切られた疑い）"); // 1日は最大288行
  if (rows.length === 0) return "unknown";
  return rows.some((r) => r.venue_code === venueCode) ? "open" : "closed";
}

/**
 * その日の全場の races（1回の読み。締切の時刻・中止・グレード・節名・日目）。
 * 中止は画面の isRaceCancelled と同じ（確定かつ結果なし）。race_results・race_conditions は race_id が主キーなので入れ子は1件か null
 * @param {{date: string, env?: Record<string, string|undefined>, fetchImpl?: typeof fetch}} args
 */
export async function readDayRaces({ date, env = process.env, fetchImpl = (...a) => fetch(...a) }) {
  const getRows = restReader({ date, env, fetchImpl, timeoutMs: DAY_RACES_TIMEOUT_MS });
  const select = "race_id,venue_code,race_number,start_time,cancellation_status,race_grade,race_conditions(race_title,series_day,is_final_day),race_results(rank1)";
  const rows = await getRows(`races?select=${select}&race_id=like.${date}-*`);
  if (rows.length >= 1000) throw new PageHtmlFetchError("races が1000行に達した（切られた疑い）"); // 1日は最大288行
  return rows.map((r) => ({
    venue_code: r.venue_code,
    race_number: r.race_number,
    start_time: r.start_time ? String(r.start_time).slice(0, 5) : null,
    cancelled: isCancellationConfirmed(r.cancellation_status) && r.race_results?.rank1 == null,
    grade: GRADE_CONFIG[r.race_grade]?.label ?? null,
    title: r.race_conditions?.race_title?.normalize("NFKC").trim() || null,
    series_day: r.race_conditions?.series_day ?? null,
    is_final_day: r.race_conditions?.is_final_day ?? null,
  }));
}

/** @param {{date: string, env?: Record<string, string|undefined>, fetchImpl?: typeof fetch}} args */
export async function readPicksDay({ date, env = process.env, fetchImpl = (...a) => fetch(...a) }) {
  const getRows = restReader({ date, env, fetchImpl });
  const byIds = async (table, select, ids, extra = "") =>
    (await Promise.all(chunks(ids, IN_CHUNK).map((c) => getRows(`${table}?select=${select}&race_id=in.(${c.join(",")})${extra}`)))).flat();

  const predictions = await getRows(`outer_alert_predictions?select=race_id,p_win&race_date=eq.${date}&order=race_id`);
  // 1000行で切られたら黙って欠けた一覧になる。予想は1日 最大288行なので、1000行ちょうどは異常として止める
  if (predictions.length >= 1000) throw new PageHtmlFetchError("outer_alert_predictions が1000行に達した（切られた疑い）");
  const raceIds = predictions.map((p) => p.race_id);
  if (raceIds.length === 0) return { predictions, races: new Map(), absentRaceIds: new Set() };
  const [raceRows, absentRows, resultRows] = await Promise.all([
    byIds("races", "race_id,venue_code,race_number,start_time,cancellation_status", raceIds),
    byIds("race_start_timings", "race_id", raceIds, `&finish_mark=eq.${encodeURIComponent(ABSENT_MARK)}`),
    byIds("race_results", "race_id,rank1", raceIds, "&rank1=not.is.null"),
  ]);
  const finished = new Set(resultRows.map((r) => r.race_id));
  const races = new Map(
    raceRows.map((r) => [
      r.race_id,
      {
        venue_code: r.venue_code,
        race_number: r.race_number,
        start_time: r.start_time,
        cancelled: isCancellationConfirmed(r.cancellation_status) && !finished.has(r.race_id), // 画面の isRaceCancelled と同じ（確定かつ結果なし）。api からは src/utils を読めない
      },
    ]),
  );
  return { predictions, races, absentRaceIds: new Set(absentRows.map((r) => r.race_id)) };
}
