/**
 * コース別の決まり手の6艇の表（枠別情報タブ）の集計。純関数。
 * - 列は進入コースの順。展示の進入が全艇分そろえばその順、そろわなければ枠なり（欠場の艇を詰める）。欠場の艇は右端
 * - 1コースの列は 逃げ・差され・まくられ・まくり差され、2〜6コースの列は 1着・差し・まくり・まくり差し。母数はそのコースを走った回数
 * - 色は全国の同じコースとの差が偶然の幅を超えた所だけ
 *
 * 拡張子付きで import する（Node から直接 import して検証するため）。
 */
import { filterRecords } from "./basicInfoStats.js";
import { judgeRateVsBaseline } from "./compareBaseline.js";
import { todayCourseOf } from "./exhibitionCourse.js";
import { buildNigashiBreakdown } from "./nigashiStats.js";

export const KIMARITE_MIN_RUNS = 30;
// 1レースの約23マスを同時に判定して、偶然だけで色が付くのは約0.06マス（data-scientist 2026-12-26、公式の成績の写しで確かめた）
export const KIMARITE_Z_LINE = 2.58;
/** 開いた直後の期間が先頭 */
export const KIMARITE_PERIODS = ["current", "term", "prevTerm"];
/** 表の段。win は 1コースなら逃げ、2〜6コースなら1着 */
export const KIMARITE_KEYS = ["win", "sashi", "makuri", "makurizashi"];
const TECHNIQUE_OF = { sashi: "差し", makuri: "まくり", makurizashi: "まくり差し" };

/**
 * 艇を進入コースの順に並べる
 * @returns {{columns: {player: object, course: number|null}[], fromExhibition: boolean}} course=null は欠場
 */
export function orderByCourse(players, maintenanceRows) {
  const absent = new Set(
    (maintenanceRows ?? []).filter((r) => r.is_absent === true).map((r) => Number(r.boat_number)),
  );
  const sorted = [...(players ?? [])].sort((a, b) => a.number - b.number);
  const running = sorted.filter((p) => !absent.has(p.number));
  const exhibited = running.map((p) => todayCourseOf(maintenanceRows, p.number));
  const fromExhibition =
    running.length > 0 &&
    exhibited.every((c) => !c.assumed) &&
    new Set(exhibited.map((c) => c.course)).size === running.length;
  const columns = running
    .map((player, i) => ({ player, course: fromExhibition ? exhibited[i].course : i + 1 }))
    .sort((a, b) => a.course - b.course);
  const out = sorted.filter((p) => absent.has(p.number)).map((player) => ({ player, course: null }));
  return { columns: [...columns, ...out], fromExhibition };
}

/**
 * 表示中のレースの日より前の走を、期間で絞る
 * @param {{period: "current"|"term"|"prevTerm", raceDate: string}} options raceDate は YYYY-MM-DD
 */
export function periodRecords(records, { period, raceDate }) {
  return filterRecords((records ?? []).filter((r) => r.date < raceDate), {
    venueCode: null,
    scope: "national",
    grade: "all",
    period,
    now: new Date(`${raceDate}T12:00:00+09:00`),
  });
}

/** そのコースを走った回数 n と、段ごとの回数 */
export function countCourse(records, course) {
  const inCourse = records.filter((r) => r.actualCourse === course);
  const counts = { n: inCourse.length, win: 0, sashi: 0, makuri: 0, makurizashi: 0 };
  for (const r of inCourse) {
    const won = r.rank1 === r.boatNumber;
    if (won && (course !== 1 || r.winningTechnique === "逃げ")) counts.win += 1;
    // 1コースは「されて負けた」回数、2〜6コースは「決めて勝った」回数
    if (won === (course !== 1)) {
      for (const key of Object.keys(TECHNIQUE_OF)) {
        if (r.winningTechnique === TECHNIQUE_OF[key]) counts[key] += 1;
      }
    }
  }
  return counts;
}

/** 全国の同じコースの率（%、丸めない）。値がまだ無ければ null（色を付けずに出す） */
export function nationalRate(national, course, key) {
  const row = national?.courses?.[course];
  if (!row || !(national.races > 0) || !Number.isFinite(row[key])) return null;
  return (row[key] / national.races) * 100;
}

/**
 * 1マスの値。pct は画面の整数の率、diff は色が付くマスだけの差（画面の整数どうし）
 * @returns {{n: number, k: number, pct: number|null, base: number|null, dir: "high"|"low"|null, diff: number|null, muted: boolean}}
 */
export function judgeCell({ k, n, baseline }) {
  const pct = n > 0 ? Math.round((k / n) * 100) : null;
  const judged =
    n > 0
      ? judgeRateVsBaseline({ rate: (k / n) * 100, baseline, n, minN: KIMARITE_MIN_RUNS, zLine: KIMARITE_Z_LINE })
      : null;
  const dir = judged?.dir === "high" || judged?.dir === "low" ? judged.dir : null;
  return {
    n,
    k,
    pct,
    base: baseline ?? null,
    dir,
    diff: dir ? pct - Math.round(baseline) : null,
    muted: n < KIMARITE_MIN_RUNS,
  };
}

// 1艇の列の値
function buildColumn({ player, course }, { recordsByRacer, period, raceDate, national }) {
  if (course === null) return { player, course, state: "absent" };
  const records = recordsByRacer?.[player.racerId];
  if (!Array.isArray(records)) {
    // 登番が無い艇は取得しないので、待っても来ない
    const state = records === null || player.racerId == null ? "error" : "loading";
    return { player, course, state };
  }
  const inPeriod = periodRecords(records, { period, raceDate });
  const counts = countCourse(inPeriod, course);
  const cells = Object.fromEntries(
    KIMARITE_KEYS.map((key) => [
      key,
      judgeCell({ k: counts[key], n: counts.n, baseline: nationalRate(national, course, key) }),
    ]),
  );
  const nigashi = course === 2 ? buildNigashiBreakdown(inPeriod, 2) : null;
  return { player, course, state: "ok", n: counts.n, cells, nigashi };
}

/**
 * 表の全部の値
 * @param {{players: object[], recordsByRacer: object, maintenanceRows: object[]|null|undefined,
 *   period: "current"|"term"|"prevTerm", raceDate: string, national: object|null}} args
 *   recordsByRacer[racerId] は undefined＝取得中、null＝取得失敗、配列＝取得済み（失敗を「0走」に倒さない）
 */
export function buildCourseKimarite(args) {
  const { columns, fromExhibition } = orderByCourse(args.players, args.maintenanceRows);
  return { columns: columns.map((column) => buildColumn(column, args)), fromExhibition };
}
