/**
 * 朝の一覧の morning_digest_days.notes.inCaution（当日の全レースのイン崩れ注意度）の組み立てと検査。
 * 生成（scripts/lib/morningDigestSummary.js）と画面（/today）が同じ関数を使う（ADR-0070 の 2026-11-30 の追記）。
 *
 * - 段（level）は朝の unified が保存した値をそのまま写す（画面で閾値をかけ直さない、in-collapse-caution plan §1）
 * - 値の無いレース（中止・1号艇の欠場・件数の少ない帯）は races に入れない。racesTotal と counted で「何件中何件」を残す
 * - 読み手は、キーが無い（過去日）・版が違うなら null（欄を出さない）。版が合うのに形が不正なら RangeError
 */

/** notes.inCaution の形の版。形を変えたら上げる */
export const IN_CAUTION_NOTES_VERSION = 1;

const LEVELS = ["low", "mid", "high"];
const ROUNDS = ["junyu", "yusho", "other"];

/**
 * @param {{races: Array<{race_id:string, venue_code:number, race_number:number, start_time:string|null}>,
 *   inCautionMap: Map<string, {pct:number, n:number, level:string, round?:string, through?:string|null, basePct?:number|null}>}} params
 */
export function buildInCautionNotes({ races, inCautionMap }) {
  const listed = [];
  let through = null;
  let basePct = null;
  for (const r of [...races].sort((a, b) => a.race_id.localeCompare(b.race_id))) {
    const ic = inCautionMap.get(r.race_id);
    if (!ic) continue;
    through ??= ic.through ?? null;
    basePct ??= ic.basePct ?? null;
    listed.push({
      race_id: r.race_id,
      venue_code: r.venue_code,
      race_number: r.race_number,
      start_time: r.start_time ?? null,
      pct: ic.pct,
      n: ic.n,
      level: ic.level,
      round: ic.round ?? "other",
    });
  }
  return {
    version: IN_CAUTION_NOTES_VERSION,
    through,
    basePct,
    racesTotal: races.length,
    counted: listed.length,
    races: listed,
  };
}

function fail(what, value) {
  throw new RangeError(`notes.inCaution の ${what} が不正: ${JSON.stringify(value)}`);
}

const isInt = (v) => Number.isInteger(v);
const inRange = (v, lo, hi) => isInt(v) && v >= lo && v <= hi;

function countsOk(ic) {
  return (
    isInt(ic.racesTotal) &&
    isInt(ic.counted) &&
    ic.counted === ic.races.length &&
    ic.counted <= ic.racesTotal
  );
}

function headOk(ic) {
  const baseOk = ic.basePct === null || inRange(ic.basePct, 0, 100);
  const throughOk = ic.through === null || /^\d{4}-\d{2}-\d{2}$/.test(String(ic.through));
  return baseOk && throughOk;
}

function raceOk(r) {
  return (
    typeof r?.race_id === "string" &&
    inRange(r.venue_code, 1, 24) &&
    isInt(r.race_number) &&
    (r.start_time === null || typeof r.start_time === "string") &&
    inRange(r.pct, 0, 100) &&
    isInt(r.n) &&
    r.n > 0 &&
    LEVELS.includes(r.level) &&
    ROUNDS.includes(r.round)
  );
}

/**
 * @param {unknown} notes morning_digest_days.notes
 * @returns {Readonly<ReturnType<typeof buildInCautionNotes>>|null}
 */
export function readInCautionNotes(notes) {
  const ic = notes?.inCaution;
  if (ic === undefined || ic === null) return null;
  if (ic.version !== IN_CAUTION_NOTES_VERSION) return null;
  if (!Array.isArray(ic.races)) fail("races", ic.races);
  if (!countsOk(ic)) fail("件数", { racesTotal: ic.racesTotal, counted: ic.counted, listed: ic.races.length });
  if (!headOk(ic)) fail("through・basePct", { through: ic.through, basePct: ic.basePct });
  const bad = ic.races.find((r) => !raceOk(r));
  if (bad !== undefined) fail("レース", bad);
  return Object.freeze({ ...ic, races: Object.freeze(ic.races.map((r) => Object.freeze({ ...r }))) });
}

/**
 * 朝に写した注意度の行へ、後で変わった締切と中止を当てる（/today の当日だけ）。段・割合は朝の値のまま。
 * 中止のレースは一覧・会場の数・「何レース中何レース」の両方から外す（トップの TodaysVolatilityHighlights と同じ）。
 * 外した件数は cancelled に残す（画面が1行で断る）。
 * raceIds（当日の全レース）があれば、総数と外した件数を全レースで数える。無ければ、注意度の無いレースの中止は分からず racesTotal に残る。
 * 欄が無い・注意度が1件も無い・形が不正な日は day をそのまま返す
 * @template {{notes?: unknown}|null} D
 * @param {D} day morning_digest_days の行
 * @param {{startTimes: Map<string, string>, cancelledRaceIds: Set<string>, raceIds?: Set<string>}} live 今の races の締切（無いレースは朝の値）と中止
 * @returns {D}
 */
export function withLiveRaces(day, { startTimes, cancelledRaceIds, raceIds = null }) {
  let ic = null;
  try {
    ic = readInCautionNotes(day?.notes);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error; // 形の不正は欄の側が失敗として出す
  }
  if (ic === null || ic.races.length === 0) return day;
  const races = ic.races
    .filter((r) => !cancelledRaceIds.has(r.race_id))
    .map((r) => ({ ...r, start_time: startTimes.get(r.race_id) ?? r.start_time }));
  // 朝の行にだけあるレースも足す（総数が注意度の件数を下回らない）
  const all = [...new Set([...(raceIds ?? []), ...ic.races.map((r) => r.race_id)])];
  const cancelled = all.filter((id) => cancelledRaceIds.has(id)).length;
  const racesTotal = (raceIds ? all.length : ic.racesTotal) - cancelled;
  return { ...day, notes: { ...day.notes, inCaution: { ...ic, cancelled, racesTotal, counted: races.length, races } } };
}

const byStartTime = (a, b) =>
  String(a.start_time ?? "99").localeCompare(String(b.start_time ?? "99")) ||
  a.venue_code - b.venue_code;

/**
 * /today の欄の形: 会場ごとの段のレース数（会場コード順）と、崩れやすい・堅めのレース（締切の早い順）。
 * @param {ReturnType<typeof readInCautionNotes>} ic readInCautionNotes の戻り（null でない）
 */
export function summarizeInCautionNotes(ic) {
  const byVenue = new Map();
  for (const r of ic.races) {
    const v = byVenue.get(r.venue_code) ?? { venueCode: r.venue_code, high: 0, mid: 0, low: 0 };
    v[r.level] += 1;
    byVenue.set(r.venue_code, v);
  }
  const ofLevel = (level) => ic.races.filter((r) => r.level === level).sort(byStartTime);
  return {
    venues: [...byVenue.values()].sort((a, b) => a.venueCode - b.venueCode),
    high: ofLevel("high"),
    low: ofLevel("low"),
  };
}
