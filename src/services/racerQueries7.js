// 領域: racer。選手の推移の線の下の段（節ごとのモーターの号機と会場内順位。レーン B の after B）の読み

import { supabase } from "./supabaseClient.js";
import { chunkArray, withCache } from "./core.js";
import { meetMotorBand, racerMeetsOf } from "../pure/racerMeetMotors.js";

// PostgREST が1回に返す行の上限
const PAGE = 1000;

// 読みの失敗は意味の分かる文で投げる（supabaseClient の throwOnError に頼り切らず、ここでも error を見る。
// 黙って空にすると、号機が消えたり少ない母数で上・中・下を出したりする。AGENTS「失敗を『データなし』にしない」）
function rowsOrThrow({ data, error }, what) {
  if (error) throw new Error(`racer_meet_motors: race_entries の読みの失敗（${what}）: ${error.message}`);
  return data ?? [];
}

// その選手の走の出走表の行。推移の点は60走までで、1000行に届かない
async function fetchOwnEntries(racerId, raceIds) {
  const pages = await Promise.all(
    chunkArray(raceIds, 150).map((chunk) =>
      supabase
        .from("race_entries")
        .select("race_id, motor_number, motor_2rate")
        .eq("racer_id", racerId)
        .in("race_id", chunk),
    ),
  );
  return new Map(
    pages
      .flatMap((res) => rowsOrThrow(res, `選手 ${racerId} の走`))
      .map((e) => [e.race_id, { motorNumber: e.motor_number, motor2Rate: e.motor_2rate == null ? null : Number(e.motor_2rate) }]),
  );
}

// 会場の、節の初日から最終日までの出走表の全ての行のモーター2連率（1日72行、長い節でも1000行の輪で取り切る）
async function fetchMeetPool({ venue, start, end }) {
  const venuePart = String(venue).padStart(2, "0");
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const res = await supabase
      .from("race_entries")
      .select("race_id, boat_number, motor_2rate")
      .like("race_id", `____-__-__-${venuePart}-%`)
      .gte("race_id", start)
      .lte("race_id", `${end}-99`)
      .order("race_id")
      .order("boat_number")
      .range(from, from + PAGE - 1);
    const rows = rowsOrThrow(res, `節 ${venue} ${start}〜${end}`);
    out.push(...rows.map((r) => (r.motor_2rate == null ? null : Number(r.motor_2rate))));
    if (rows.length < PAGE) return out;
  }
}

/**
 * 推移の線の点（その選手の走）の節ごとの号機と会場内順位。失敗は例外のまま（「データなし」にしない）。
 * @param {string|number} racerId
 * @param {string[]} raceIds 推移の線の点の raceId（昇順）
 * @returns {Promise<ReturnType<typeof meetMotorBand>>}
 */
export function getRacerMeetMotors(racerId, raceIds) {
  if (!supabase) throw new Error("Supabase client not initialized");
  if (raceIds.length === 0) return Promise.resolve([]);
  return withCache(`racer-meet-motors-v1-${racerId}-${raceIds[0]}-${raceIds.at(-1)}-${raceIds.length}`, async () => {
    const meets = racerMeetsOf(raceIds);
    const [own, pools] = await Promise.all([fetchOwnEntries(racerId, raceIds), Promise.all(meets.map(fetchMeetPool))]);
    const poolByStart = new Map(meets.map((m, i) => [`${m.venue}-${m.start}`, pools[i]]));
    return meetMotorBand(raceIds, own, (m) => poolByStart.get(`${m.venue}-${m.start}`) ?? []);
  });
}

/**
 * 集計中の期（5/1・11/1 から今日まで）の着のコードごとの件数（racer_term_stats、ADR-0104。毎晩の Cron が書く）。
 * 選手1人×1期で、層（kb・main）×グレード×優勝戦かの行が数行。率・勝率は src/pure/racerTermProgress.js で出す。
 * 公式の期別成績と、2027年前期の1,618人で出走・勝率・2連対率が全員一致（2026-12-02、窓口の照合）
 * @param {number|string} racerId
 * @param {string} termStart `YYYY-MM-01`（termStartOf(今日)）
 * @returns {Promise<object[]>}
 */
export function getRacerTermStats(racerId, termStart) {
  return withCache(`racer-term-stats-v1-${racerId}-${termStart}`, async () => {
    if (!supabase) throw new Error("Supabase client not initialized");
    // 失敗は throwOnError で例外になる（ADR-0069）。どの読みかを足して投げ直す
    try {
      const { data } = await supabase
        .from("racer_term_stats")
        .select("race_grade, is_final, p1, p2, p3, p4, p5, p6, f, l0, l1, k0, k1, s0, s1, s2")
        .eq("racer_id", racerId)
        .eq("term_start", termStart);
      return data ?? [];
    } catch (err) {
      throw new Error(`racer_term_stats の読みの失敗（選手 ${racerId}・${termStart}）: ${err.message}`, { cause: err });
    }
  });
}

/**
 * 6艇分の集計中の期（racer_term_stats）を1本で読む。出走表の基本情報の勝率の推移の「今期の途中」（案B）用。
 * 1艇ずつ読む getRacerTermStats だと6本になるので、.in で束ねる（1艇あたり数行で、6艇でも1000行の上限の内）
 * @param {ReadonlyArray<number|string>} racerIds
 * @param {string} termStart `YYYY-MM-01`
 * @returns {Promise<Record<string, object[]>>} 登録番号（文字列）→ その艇の行（行の無い艇は入らない）。withCache が localStorage に JSON で保存するので、Map でなく素のオブジェクトで返す（Map だと開き直した後に壊れる）
 */
export function getRacersTermStats(racerIds, termStart) {
  const ids = [...new Set(racerIds.map(Number))].sort((a, b) => a - b);
  return withCache(`racers-term-stats-v1-${ids.join(",")}-${termStart}`, async () => {
    if (!supabase) throw new Error("Supabase client not initialized");
    if (ids.length === 0) return {};
    try {
      const { data } = await supabase
        .from("racer_term_stats")
        .select("racer_id, race_grade, is_final, p1, p2, p3, p4, p5, p6, f, l0, l1, k0, k1, s0, s1, s2")
        .in("racer_id", ids)
        .eq("term_start", termStart);
      const byRacer = {};
      for (const row of data ?? []) (byRacer[row.racer_id] ??= []).push(row);
      return byRacer;
    } catch (err) {
      throw new Error(`racer_term_stats の読みの失敗（${ids.length}人・${termStart}）: ${err.message}`, { cause: err });
    }
  });
}
