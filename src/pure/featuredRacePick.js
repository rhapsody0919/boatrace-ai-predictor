/**
 * /today「今日の注目レース」の選び方（オーナー承認 2026-12-19: 1号艇がいちばん崩れやすいレース）。
 * 材料は朝の生成が保存した物だけ: notes.inCaution.races（全レースの注意度）と、同じ日のまくりの行。
 *
 * - 「崩れやすい」（level=high）の中から選ぶ。0件の日は null（注目を出さない。堅いレースを注目にしない）
 * - 締切前のレースがあれば、その中から選ぶ（締切済みを注目にしない）。全部締切後なら締切後も含めて選ぶ
 * - 順: 注意度が高い → 優勝戦 → 準優勝戦 → レース番号が大きい → まくりの地力（z）が高い → 締切が早い → race_id
 * - そのレースにまくりの行があれば選手の事実を添える。無ければ選手の行は出さない（新しい取得はしない）
 */

import { readInCautionNotes } from "./todayInCautionNotes.js";

const ROUND_RANK = { yusho: 2, junyu: 1, other: 0 };

const hhmm = (race) => String(race.start_time ?? "").slice(0, 5);

/**
 * @param {Array<{race_id:string, pct:number, round:string, race_number:number, start_time:string|null, level:string}>} races notes.inCaution.races
 * @param {Array<{race_id:string}>} makuriRows 同じ日のまくりの行
 * @param {(row: object) => number|null} zOf 行の地力の z（digestMetrics の computeZScore を当てた物）
 * @param {string|null} nowHHMM 画面を開いた時刻（JST の HH:MM）。null は時刻で絞らない（過去日）
 * @returns {{race: object, makuri: object|null}|null}
 */
export function pickStormRace(races, makuriRows, zOf, nowHHMM = null) {
  const bestMakuri = new Map();
  for (const row of makuriRows) {
    const z = zOf(row);
    if (z == null) continue;
    const cur = bestMakuri.get(row.race_id);
    if (!cur || z > cur.z) bestMakuri.set(row.race_id, { row, z });
  }
  const high = races.filter((r) => r.level === "high");
  if (high.length === 0) return null;
  const upcoming = nowHHMM ? high.filter((r) => hhmm(r) > nowHHMM) : high;
  const pool = upcoming.length > 0 ? upcoming : high;
  const zOfRace = (r) => bestMakuri.get(r.race_id)?.z ?? -Infinity;
  const [top] = [...pool].sort(
    (a, b) =>
      b.pct - a.pct ||
      (ROUND_RANK[b.round] ?? 0) - (ROUND_RANK[a.round] ?? 0) ||
      b.race_number - a.race_number ||
      zOfRace(b) - zOfRace(a) ||
      hhmm(a).localeCompare(hhmm(b)) ||
      a.race_id.localeCompare(b.race_id),
  );
  return { race: top, makuri: bestMakuri.get(top.race_id)?.row ?? null };
}

/**
 * 選んだレースを、注目カードが読む行の形にする。選手の欄はまくりの行がある日だけ（reason は付けない）。
 * @param {NonNullable<ReturnType<typeof pickStormRace>>} pick
 * @param {string} digestDate
 * @param {number|null} basePct 全レースの1号艇が1着を逃した割合（notes.inCaution.basePct）。比べる基準として添える
 */
export function stormFeaturedRow({ race, makuri }, digestDate, basePct = null) {
  const racePart = {
    digest_date: digestDate,
    race_id: race.race_id,
    venue_code: race.venue_code,
    race_number: race.race_number,
    start_time: race.start_time,
    in_caution_pct: race.pct,
    in_caution_n: race.n,
    in_caution_level: race.level,
    in_caution_base_pct: basePct,
  };
  // 選手が無い日の結果は、崩れの対象の1号艇の着順（boat_number=1）で添える
  if (makuri === null) return { ...racePart, section: "featured", storm: true, racer_id: null, racer_name: null, boat_number: 1, detail: { from: "storm" } };
  return { ...makuri, ...racePart, section: "featured", storm: true, detail: { from: "makuri", baselineGrade: makuri.detail?.baselineGrade ?? null } };
}

/**
 * 注目レースの理由の文（朝の保存の文）を出すか。人のカード（FeaturedRaceCard）とボット向け /today が同じ関数を使う。
 * 注意度の画面で、旧のイン崩れ指数で書いた文を出すと隣の注意度の値と食い違うので出さない（BOA-822 公開のファン評価 P1）
 */
export function showsFeaturedReason(reason, cautionEnabled) {
  if (!reason) return false;
  return !(cautionEnabled && reason.includes("イン崩れ指数"));
}

/**
 * 画面が使う注目の行。注意度が使える日は pickStormRace で選び（0件の日は null）、使えない日は朝の保存の行のまま。
 * 注意度の形が不正（RangeError）なときも朝の保存の行にする（欄の側が失敗として出す）。
 * @param {{day: {digest_date: string, notes?: unknown}|null, sections: {makuri?: object[]}, featured: object|null}} view
 * @param {{enabled: boolean, nowHHMM: string|null, zOf: (row: object) => number|null}} env
 */
export function featuredRowOf({ day, sections, featured }, { enabled, nowHHMM, zOf }) {
  if (!enabled || !day) return featured;
  let ic = null;
  try {
    ic = readInCautionNotes(day.notes);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  if (ic === null) return featured;
  const pick = pickStormRace(ic.races, sections.makuri ?? [], zOf, nowHHMM);
  return pick && stormFeaturedRow(pick, day.digest_date, ic.basePct);
}
