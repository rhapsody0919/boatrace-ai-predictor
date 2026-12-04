/**
 * スリット隊形×コースの1着・2着以内・3着以内を1日分数える（純粋関数）。書き手は slit_course_daily・slit_course_days
 * （マイグレーション 226）へ書く。案と数え方: docs/design/wt-all-venues-board/db-draft.md §1-1・§3-2
 * - レース: has_result かつ race_status が no_race でない（races_total）
 * - 母集団（races_judged）: 6艇・コース1〜6が1つずつ・全艇に ST・F と出遅れが無い・1着の艇が分かる。除いた理由は重ならない順に
 *   flying_or_late → st_missing → course_invalid → no_winner
 * - F・出遅れは is_flying・is_late_start に加え、着欄（finish_mark の F・L）と成績コード（finish_code の F・L0・L1）も見る
 *   （本体は L でも is_late_start が false で ST が残る行がある。docs/knowledge/data-columns.md、v16_pool.py と同じ）
 * - no_winner: 1着の位置の艇に finish_rank が無いレース（着の列が欠けた日に、分母だけ数えて率を黙って下げない）
 * - 形は slitForms の1段目。1レースが複数の形に当たる。all は母集団の全レース
 * - 着は race_facts.finish_order の位置（同着は艇番の順に詰めてある）。finish_rank が無い艇（非完走・返還）は数えない
 *   （本体の期間の finish_order は、完走が3艇未満だと rank1〜3 に非完走の艇が入る。raceOutcomeFilters.js placedRanks）
 */
import { SLIT_FORMS, slitForms } from "./slitForms.js";

/** 数え方を変えたら上げる（上げたら全期間の取り直し。db-draft §3-2） */
export const SLIT_COURSE_RULE_VERSION = 1;
export const SLIT_COURSE_CLASSES = ["A1", "A2", "B1", "B2", "none"];
export const SLIT_COURSE_FORMS = ["all", ...SLIT_FORMS];
export const EXCLUDE_REASONS = ["flying_or_late", "st_missing", "course_invalid", "no_winner"];
const FL_MARKS = new Set(["F", "L"]);
const FL_CODES = new Set(["F", "L0", "L1"]);
// 出走表の級が読めないときの印（scripts/lib/scrapeToJson.js）。NULL と同じく none にする
const UNKNOWN_CLASS = new Set(["-", ""]);
const COURSES = [1, 2, 3, 4, 5, 6];

/** 1号艇の級。NULL と読めない印（"-"・空）は none、知らない文字は throw（形式の変化を黙って none にしない） */
export function boat1ClassOf(value) {
  if (value === null || value === undefined || UNKNOWN_CLASS.has(value)) return "none";
  if (SLIT_COURSE_CLASSES.includes(value) && value !== "none") return value;
  throw new Error(`run_facts.racer_class が想定外: ${JSON.stringify(value)}`);
}

const isMissing = (v) => v === null || v === undefined || v === "";

/**
 * 1レースの判定。数えないレースは { excluded: 理由 }、数えるレースは { cls, forms, first, top2, top3 }（コース順の 0/1）
 * @param {{finish_order?: (number|null)[]|null}} race
 * @param {Array<{boat_number: number, course: number|null, start_timing: number|string|null, is_flying: boolean|null,
 *   is_late_start: boolean|null, finish_mark?: string|null, finish_code?: string|null, finish_rank: number|null,
 *   racer_class: string|null}>} runs
 */
export function judgeRace(race, runs) {
  const flOrLate = (r) =>
    r.is_flying === true || r.is_late_start === true || FL_MARKS.has(r.finish_mark) || FL_CODES.has(r.finish_code);
  if (runs.some(flOrLate)) return { excluded: "flying_or_late" };
  if (runs.some((r) => isMissing(r.start_timing))) return { excluded: "st_missing" };
  const byCourse = new Map(runs.map((r) => [Number(r.course), r]));
  // 6艇でない・コースが欠ける・重なる
  if (runs.length !== 6 || !COURSES.every((c) => byCourse.has(c))) return { excluded: "course_invalid" };
  const boat1 = runs.find((r) => Number(r.boat_number) === 1);
  if (!boat1) return { excluded: "course_invalid" };
  const hit = slitForms(COURSES.map((c) => Number(byCourse.get(c).start_timing)), 1);
  const order = (race.finish_order ?? []).map((b) => (b === null || b === undefined ? null : Number(b)));
  const posOf = (run) => (isMissing(run.finish_rank) ? 0 : order.indexOf(Number(run.boat_number)) + 1);
  const pos = COURSES.map((c) => posOf(byCourse.get(c)));
  if (!pos.includes(1)) return { excluded: "no_winner" };
  return {
    cls: boat1ClassOf(boat1.racer_class),
    forms: ["all", ...SLIT_FORMS.filter((f) => hit[f])],
    first: pos.map((p) => (p === 1 ? 1 : 0)),
    top2: pos.map((p) => (p >= 1 && p <= 2 ? 1 : 0)),
    top3: pos.map((p) => (p >= 1 && p <= 3 ? 1 : 0)),
  };
}

const emptyDaily = (raceDate, cls, form) => {
  const row = { race_date: raceDate, boat1_class: cls, form, races: 0 };
  for (const k of ["first", "top2", "top3"]) for (const c of COURSES) row[`${k}_c${c}`] = 0;
  return row;
};

/**
 * 1日分を数える。slit_course_daily は 5級×8形の40行を常に返す（無い組は0。前回あって今回無い組を0で上書きする）。
 * slit_course_days は入力の race_facts に出た会場ごとに1行
 * @param {{raceDate: string, races: object[], runs: object[], computedAt: string, ruleVersion?: number}} input
 * @returns {{dailyRows: object[], dayRows: object[]}}
 */
export function tallySlitCourseDay({ raceDate, races, runs, computedAt, ruleVersion = SLIT_COURSE_RULE_VERSION }) {
  const daily = new Map();
  for (const cls of SLIT_COURSE_CLASSES)
    for (const form of SLIT_COURSE_FORMS) daily.set(`${cls}|${form}`, emptyDaily(raceDate, cls, form));
  const runsByRace = new Map();
  for (const r of runs) {
    if (!runsByRace.has(r.race_id)) runsByRace.set(r.race_id, []);
    runsByRace.get(r.race_id).push(r);
  }
  const venues = new Map();
  for (const race of races) {
    if (!String(race.race_id).startsWith(raceDate)) throw new Error(`${raceDate} の入力に別の日のレース: ${race.race_id}`);
    const v = Number(race.venue_code);
    if (!venues.has(v)) venues.set(v, { total: 0, judged: 0, excluded: Object.fromEntries(EXCLUDE_REASONS.map((k) => [k, 0])) });
    if (race.has_result !== true || race.race_status === "no_race") continue;
    const day = venues.get(v);
    day.total += 1;
    const j = judgeRace(race, runsByRace.get(race.race_id) ?? []);
    if (j.excluded) {
      day.excluded[j.excluded] += 1;
      continue;
    }
    day.judged += 1;
    for (const form of j.forms) {
      const row = daily.get(`${j.cls}|${form}`);
      row.races += 1;
      COURSES.forEach((c, i) => {
        row[`first_c${c}`] += j.first[i];
        row[`top2_c${c}`] += j.top2[i];
        row[`top3_c${c}`] += j.top3[i];
      });
    }
  }
  const dayRows = [...venues]
    .sort(([a], [b]) => a - b)
    .map(([venue, d]) => ({
      race_date: raceDate,
      venue_code: venue,
      races_total: d.total,
      races_judged: d.judged,
      excluded: d.excluded,
      rule_version: ruleVersion,
      computed_at: computedAt,
    }));
  return { dailyRows: [...daily.values()], dayRows };
}
