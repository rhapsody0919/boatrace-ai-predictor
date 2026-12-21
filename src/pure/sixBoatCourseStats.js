/** 6艇の想定コース別成績（公式の直近3期、BOA-1291）。取得・表示は呼び出し側で行う。 */
import {
  buildCourseRows,
  COURSE_RATE_MIN_ENTRIES,
} from "./racerOfficialPeriodStats.js";

import { buildTodayCourseRows } from "./courseGridStats.js";
import { judgeRateVsBaseline } from "./compareBaseline.js";

export const SIX_BOAT_WARN_ENTRIES = { 1: 10, 2: 30, 3: 30, 4: 30, 5: 42, 6: 67 };

/**
 * 6艇の行の1着率が、全国の同じコースの率（row.avg）から偶然の幅を超えて離れたかの向き（意味づけ 2026-11-26）。
 * 差を出す線未満（reliability が ok でない）は "few"。当地（isLocal）は色を付けないので "unclear"
 * （当地の得意が翌年も続くかは未検証）。枠別情報の6艇の表と出走表の想定コース1着率で共有する。
 * @returns {"high"|"low"|"unclear"|"few"}
 */
export function courseRowDir(row, isLocal = false) {
  if (row.reliability !== "ok") return "few";
  if (isLocal) return "unclear";
  return judgeRateVsBaseline({
    rate: row.winRate, baseline: row.avg, n: row.entries, minN: SIX_BOAT_WARN_ENTRIES[row.course],
  })?.dir ?? "unclear";
}

/**
 * 想定コースへの進入が0走の行に添える、全コースの進入のうち一番多いコース（同数なら全部）。
 * entriesByCourse は1〜6コースの進入数。全部0なら null
 */
export function oftenCourses(entriesByCourse) {
  const total = entriesByCourse.reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  const n = Math.max(...entriesByCourse);
  const courses = entriesByCourse.flatMap((e, i) => (e === n ? [i + 1] : []));
  return { courses, n, total };
}

/**
 * 進入0走の行の説明（カードは「—」「0 ⚠」でなく文で出す）。
 * - "noPeriods": 公式の期別成績の行が無い（新人など）。0走とは言えない
 * - "noLocalRuns": 当地（この会場）の走が1つも無い
 * - "noEntry": 走は他にあるが、想定コースには0走。often は一番多いコース
 * 進入が1以上なら null
 */
function noEntryOf({ kind, course, entriesByCourse }) {
  return { kind, course, often: oftenCourses(entriesByCourse) };
}

function assertDate(value) {
  const time = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? Date.parse(`${value}T00:00:00Z`) : NaN;
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    throw new Error("日付は有効な YYYY-MM-DD で指定してください");
  }
}

/** レース日より前に集計が終わった期だけを残す。同日終了の期は含めない。 */
export function periodsBefore(rows, raceDate) {
  assertDate(raceDate);
  return (rows ?? []).filter((row) => {
    assertDate(row.calc_to);
    return row.calc_to < raceDate;
  });
}

/**
 * players: [{number, racerId}]、periodRowsByRacer: { [racerId]: racer_period_stats[] }。
 * 想定コース＝艇番。期の選択・率は選手ページと共通、差を出す件数の線だけが異なる。
 */
export function buildSixBoatCourseRows({ players, periodRowsByRacer, raceDate, baseline }) {
  assertDate(raceDate);
  const rows = [1, 2, 3, 4, 5, 6].map((course) => {
    const player = (players ?? []).find((p) => Number(p.number) === course);
    const racerId = player?.racerId ?? null;
    const rows = racerId == null ? [] : periodRowsByRacer?.[racerId];
    const stats = buildCourseRows(periodsBefore(rows, raceDate), undefined, { showFew: true });
    const cell = stats?.courses[course - 1];
    const entries = cell?.entries ?? 0;
    const entriesByCourse = (stats?.courses ?? []).map((c) => c.entries);
    // 選手の行が取れた（rows が配列）ときだけ、0走の説明を付ける
    const noEntry =
      racerId == null || !Array.isArray(rows) || entries > 0
        ? null
        : noEntryOf({ kind: stats ? "noEntry" : "noPeriods", course, entriesByCourse });
    const reliability = entries < COURSE_RATE_MIN_ENTRIES
      ? "none"
      : entries < SIX_BOAT_WARN_ENTRIES[course] ? "warn" : "ok";
    const avg = baseline?.national?.[String(course)]?.winRate ?? null;
    const winRate = cell?.winRate ?? null;
    return {
      boat: course,
      racerId,
      course,
      wins: cell?.wins ?? 0,
      entries,
      winRate,
      top2Rate: cell?.top2Rate ?? null,
      top3Rate: cell?.top3Rate ?? null,
      // 平均ST は直近3期だけ（当地の行は持たない。/my の枠別の平均ST の部品が使う）
      avgSt: cell?.avgSt ?? null,
      avg,
      diff: reliability === "ok" && avg !== null ? winRate - avg : null,
      reliability,
      periods: stats?.periods ?? [],
      contiguous: stats?.contiguous ?? true,
      // 0走の説明は付くときだけ持つ（行の形を変えない。既存の検査が行を丸ごと比べる）
      ...(noEntry ? { noEntry } : {}),
    };
  });
  // 3艇以上が「期別成績なし」なのは取り込みの欠けを疑う（A1 が並ぶ番組でも出る）。事実の文にせず今までの表示のままにする
  const noPeriodRows = rows.filter((r) => r.noEntry?.kind === "noPeriods");
  const dropNoPeriods = ({ noEntry: _dropped, ...rest }) => rest;
  return noPeriodRows.length >= 3
    ? rows.map((r) => (r.noEntry?.kind === "noPeriods" ? dropNoPeriods(r) : r))
    : rows;
}

/**
 * 当地の6艇分。scopedByRacer は呼び出し側で表示レースより前に絞った履歴。
 * 1艇ずつの当地行と同じ値を使い、取得中・失敗を正常な0走と区別する。
 */
export function buildSixBoatLocalRows({ players, scopedByRacer, venueCode, now, baseline }) {
  return [1, 2, 3, 4, 5, 6].map((course) => {
    const player = (players ?? []).find((p) => Number(p.number) === course);
    const racerId = player?.racerId ?? null;
    const records = racerId == null ? [] : scopedByRacer?.[racerId];
    const row = {
      boat: course, racerId, course, wins: null, entries: 0,
      winRate: null, top2Rate: null, top3Rate: null, avgSt: null, avg: null, diff: null,
      reliability: records === undefined ? "loading" : "error",
      periods: [], contiguous: true,
    };
    if (records === undefined || records === null) return row;
    const localN = (c) =>
      buildTodayCourseRows(records, { venueCode, course: c, now }).find((r) => r.key === "local").n;
    const local = buildTodayCourseRows(records, { venueCode, course, now })
      .find((r) => r.key === "local");
    const entries = local.n;
    const entriesByCourse = [1, 2, 3, 4, 5, 6].map(localN);
    // 進入コースが取れていない走（actualCourse が null）は1〜6コースのどれにも入らない。
    // その走だけが当地にあるときは「当地の出走なし」と断定せず、説明を付けない（今までの表示のまま）
    const anyLocalRun = records.some((r) => r.venueCode === venueCode);
    const known = entriesByCourse.some((e) => e > 0);
    const noEntry =
      entries > 0 || (!known && anyLocalRun)
        ? null
        : noEntryOf({ kind: known ? "noEntry" : "noLocalRuns", course, entriesByCourse });
    const { winRate, top2Rate, top3Rate } = local.metrics;
    const reliability = entries < COURSE_RATE_MIN_ENTRIES
      ? "none"
      : entries < SIX_BOAT_WARN_ENTRIES[course] ? "warn" : "ok";
    const avg = baseline?.venue?.byCourse?.[String(course)]?.winRate ?? null;
    return {
      ...row,
      wins: entries === 0 ? 0 : Math.round(winRate * entries / 100),
      entries, winRate, top2Rate, top3Rate, avg, reliability,
      ...(noEntry ? { noEntry } : {}),
      diff: reliability === "ok" && avg !== null ? winRate - avg : null,
    };
  });
}
