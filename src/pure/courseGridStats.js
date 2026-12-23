// RA41（BOA-1674）で src/components/race/courseGridStats.js から pure の根へ移した（中身は変えていない）
/**
 * 枠別情報タブの「コース別成績グリッド」の集計（phase a FR-1 / T3-1）
 *
 * 設計: docs/design/analysis-visualization-upgrade/screens.md §3.1.1
 *
 * ## 共通コンポーネントにしない理由
 *
 * 当初は `CrossTabGrid` として汎用化する予定だったが、使う箇所が1つしか
 * 無いことが分かったため取り下げた（spec.md FR-0、2026-09-23ユーザー判断）。
 * FR-2（基本情報タブ）は「グリッド化はしない」と決定済みで、「条件別」タブは
 * 行＝条件・列＝値とnの1次元テーブル。2例目が現れた時点で切り出す。
 *
 * ## 艇番ではなく実進入コースで数える
 *
 * 従来このタブが使っていた `racer_aggregated_stats.courseRaceCounts` は
 * 艇番＝コースの前提で、実際の進入コース変化を区別できなかった（BOA-257の制約）。
 * BOA-257はDoneで `race_results.actual_course_N` の充足率は99.7〜99.9%なので、
 * `getRacerScopedRaceStats` の `actualCourse` で数える。
 * `actualCourse` が取れないレースは母数から自然に落ちる。
 *
 * 同じサイト内で艇番基準と実進入コース基準が混在する点は横断課題として
 * BOA-302 が起票済み（重複起票しない）。グリッドには「実進入コース基準」と注記する。
 */
// 拡張子付きで書く。Nodeから直接importして検証するため
// （scripts/maintenance/verify-frontend-pure-functions.js）
import {
  filterRecords,
  computeRates,
  currentTermStart,
  previousTermRange,
} from "./basicInfoStats.js";
import { getDaysAgoJST } from "./jstDate.js";

export const GRID_COURSES = [1, 2, 3, 4, 5, 6];

/**
 * グリッドの行（期間・条件）。`filterRecords` に渡す絞り込み条件の組。
 * 期間は「今期／前の期／全期間」（docs/design/period-units/spec.md §4、オーナー 2026-12-22）。
 * 直近3ヶ月・1ヶ月は外した（1コース数走で偶然で動く）。期はレースの日で決まる（now）
 */
export const GRID_ROWS = [
  { key: "term", scope: "national", grade: "all", period: "term" },
  { key: "prevTerm", scope: "national", grade: "all", period: "prevTerm" },
  { key: "current", scope: "national", grade: "all", period: "current" },
  { key: "local", scope: "local", grade: "all", period: "current" },
  { key: "ippan", scope: "national", grade: "ippan", period: "current" },
  { key: "sgg1", scope: "national", grade: "sgg1", period: "current" },
];

/**
 * 選手の出走履歴から、行（期間・条件）× 列（実進入コース1〜6）のセルを組み立てる。
 *
 * @param {Array<Object>} records `getRacerScopedRaceStats` の戻り値
 * @param {{venueCode: number|null, metric: "winRate"|"top2Rate"|"top3Rate", now?: Date}} options
 *   `now` は今期・前の期の区切りの基準の日。過去のレースではそのレースの日を渡す
 *   （BOA-603。省略すると今日。今日を起点にすると、過去のレースで期間がずれる）
 * @returns {Array<{key: string, cells: Array<{course: number, value: number|null, n: number}>}>}
 *   n=0 のセルは value=null（画面は「—」を出す）
 */
export function buildCourseGrid(records, { venueCode, metric, now }) {
  const all = Array.isArray(records) ? records : [];
  return GRID_ROWS.map((row) => {
    const filtered = filterRecords(all, {
      venueCode,
      scope: row.scope,
      grade: row.grade,
      period: row.period,
      now,
    });
    const cells = GRID_COURSES.map((course) => {
      const inCourse = filtered.filter((r) => r.actualCourse === course);
      const rates = computeRates(inCourse);
      return {
        course,
        value: rates.n > 0 ? rates[metric] : null,
        n: rates.n,
      };
    });
    return { key: row.key, cells };
  });
}

/**
 * セルをタップしたときに出す「そのコースの直近N走」を、取得済みのrecordsから取り出す。
 *
 * 追加のSupabaseクエリは要らない（`getRacerScopedRaceStats` が既に全走を持っている）。
 * 従来は race_entries.boat_number（艇番）基準で直近走を別クエリしていたが、
 * 母集団が違うため、グリッドを実進入コース基準にした時点で使えなくなった
 * （旧メソッドは呼び出し元が無くなったため削除済み）。
 *
 * @param {Array<Object>} records `getRacerScopedRaceStats` の戻り値
 * @param {{venueCode: number|null, rowKey: string, course: number, count?: number, now?: Date}} options
 *   `now` は今期・前の期の区切りの基準の日。過去のレースではそのレースの日を渡す
 *   （BOA-603。省略すると今日。今日を起点にすると、過去のレースで期間がずれる）
 * @returns {Array<Object>} 古い順（左が古い）。`RecentRunsBar` が左に「古い」、右に
 *   「新しい」と書くのと、今節の推移（左が古い）に向きをそろえる。以前は新しい順を
 *   返していて、帯の「古い→新しい」と実際の並びが逆だった（BOA-601）
 */
export function getCourseRecentRuns(
  records,
  { venueCode, rowKey, course, count = 10, now },
) {
  const row = GRID_ROWS.find((r) => r.key === rowKey) ?? GRID_ROWS[0];
  const filtered = filterRecords(Array.isArray(records) ? records : [], {
    venueCode,
    scope: row.scope,
    grade: row.grade,
    period: row.period,
    now,
  });
  return (
    filtered
      .filter((r) => r.actualCourse === course)
      // race_id（YYYY-MM-DD-VV-RR）で並べ直してから切る。records は日付だけで並んで
      // いることがあり（BOA-588）、同じ日の2走の左右が読み込むたびに入れ替わった
      // （ファン評価2周目）
      .sort((a, b) => a.raceId.localeCompare(b.raceId))
      .slice(-count)
  );
}

/** 既定ビュー（今日の想定コース）で同時に出す3指標 */
export const TODAY_METRICS = ["winRate", "top2Rate", "top3Rate"];

/**
 * 全選手の母数（数万走）を短く書く（ja「8.2万」、en「82K」）。375px で表の列を広げない（ファン評価 12/07 2周目）
 * @param {number} n 走数
 * @param {string} lang 言語（Intl のロケール）
 * @returns {string}
 */
export const compactCount = (n, lang) =>
  new Intl.NumberFormat(lang, { notation: "compact", maximumFractionDigits: 1 }).format(n);

/**
 * 今日の想定コース1本に絞って、行（期間・条件）× 3指標 + n を組み立てる（純関数）。
 *
 * 2026-09-24のユーザー判断で既定ビューをこれに変えた。6コース×1指標の表は
 * モバイル390pxで横スクロールが要り、ライト層に読まれていなかった（ファン4名の
 * 検討結果）。列を1本に絞ると横幅が余るので、**1着率・2連対率・3連対率を
 * 同時に出せる**（従来は3つから1つを選ばせていた）。最も見られる部分では
 * 情報が減るどころか増える。
 *
 * @param {Array<Object>} records `getRacerScopedRaceStats` の戻り値
 * @param {{venueCode: number|null, course: number, now?: Date}} options
 *   `now` は今期・前の期の区切りの基準の日。過去のレースではそのレースの日を渡す
 *   （BOA-603。省略すると今日。今日を起点にすると、過去のレースで期間がずれる）
 * @returns {Array<{key: string, metrics: Record<string, number|null>, n: number}>}
 */
export function buildTodayCourseRows(records, { venueCode, course, now }) {
  // course が数値でないときに素通りさせると、`actualCourse === null` の走
  // （実進入コースが取れていないレース）を「今日のコース」として数えてしまう
  const all = Number.isInteger(course) && Array.isArray(records) ? records : [];
  return GRID_ROWS.map((row) => {
    const filtered = filterRecords(all, {
      venueCode,
      scope: row.scope,
      grade: row.grade,
      period: row.period,
      now,
    }).filter((r) => r.actualCourse === course);
    const rates = computeRates(filtered);
    return {
      key: row.key,
      n: rates.n,
      metrics: Object.fromEntries(
        TODAY_METRICS.map((m) => [m, rates.n > 0 ? rates[m] : null]),
      ),
    };
  });
}

/**
 * 全期間の行の見出しに添える、集計した期間の初日（純関数）。直書きの「2025/12〜」を値から出す（period-units spec §5 の5）。
 * 全期間は取得の窓の初日（windowFrom、見た日の730日前）と当サイトの記録の始まり（recordFrom）の遅い方から。
 * 記録の始まりが初日なら clipped（「当サイトの記録から」を添える）。期をまたぐので年はいつも付ける（withYear）
 * @param {{recordFrom: string, windowFrom: string}} options どちらも YYYY-MM-DD
 * @returns {{from: string, to: null, clipped: boolean, withYear: true}}
 */
export function allPeriodRange({ recordFrom, windowFrom }) {
  const from = windowFrom > recordFrom ? windowFrom : recordFrom;
  return { from, to: null, clipped: from === recordFrom, withYear: true };
}

/**
 * 今期・前の期の行の見出しに添える、集計した期間（純関数）。
 * 当サイトの記録の始まり（recordFrom）より前は集計できないので始まりを切り、clipped を立てる。
 * 前の期の全部が記録の前なら none。ほかの行は null
 * @param {string} rowKey `GRID_ROWS` の key
 * @param {{now?: Date, recordFrom: string}} options `now` は期の区切りの基準の日（レースの日）
 * @returns {{from: string, to: string|null, clipped: boolean}|{none: true}|null}
 */
export function termRowRange(rowKey, { now, recordFrom }) {
  const date = getDaysAgoJST(0, now);
  if (rowKey === "term") {
    const from = currentTermStart(date);
    if (!from) return null;
    return from < recordFrom
      ? { from: recordFrom, to: null, clipped: true }
      : { from, to: null, clipped: false };
  }
  if (rowKey === "prevTerm") {
    const prev = previousTermRange(date);
    if (!prev) return null;
    if (prev.to < recordFrom) return { none: true };
    return prev.from < recordFrom
      ? { from: recordFrom, to: prev.to, clipped: true }
      : { ...prev, clipped: false };
  }
  return null;
}

/**
 * 枠なり進入率（枠番どおりのコースに入った割合）を求める（純関数）。
 *
 * 「本日の想定進入」が枠なり進入の仮定であることを断るために出す。
 * 実測（全261,528走）では枠番どおりが90.90%、1つずれが7.06%、
 * 2つ以上ずれが2.04%。選手1,610人（50走以上）の平均は90.5%で、
 * **枠なり率100%の選手は1人もいない**（最小31.5%、80%未満が107人）。
 *
 * @param {Array<Object>} records `getRacerScopedRaceStats` の戻り値
 * @returns {{rate: number|null, n: number}}
 */
export function computeWakuNariRate(records) {
  const withCourse = (Array.isArray(records) ? records : []).filter(
    (r) => r.actualCourse !== null && r.actualCourse !== undefined,
  );
  if (withCourse.length === 0) return { rate: null, n: 0 };
  const same = withCourse.filter((r) => r.actualCourse === r.boatNumber).length;
  return { rate: (same / withCourse.length) * 100, n: withCourse.length };
}

/**
 * 本人の1コース全走に対する、まくられ・差されの内訳（spec §1.8）。
 * @param {Array<Object>} records レースより前に絞った本人の履歴（recordsBeforeRace）
 * @param {{now?: Date}} options 全期間行と同じ期間判定の基準日
 * @returns {{n: number, makurare: number, sashi: number, makurarePct: number|null,
 *   sashiPct: number|null, reliable: boolean, from: string|null, to: string|null}}
 */
export function buildCourse1LossBreakdown(records, { now } = {}) {
  const row = GRID_ROWS.find((r) => r.key === "current");
  const inCourse = filterRecords(Array.isArray(records) ? records : [], {
    venueCode: null,
    scope: row.scope,
    grade: row.grade,
    period: row.period,
    now,
  }).filter((r) => r.actualCourse === 1);
  let makurare = 0;
  let sashi = 0;
  let from = null;
  let to = null;
  for (const r of inCourse) {
    if (r.rank1 !== r.boatNumber) {
      if (r.winningTechnique === "まくり") makurare += 1;
      if (r.winningTechnique === "差し") sashi += 1;
    }
    if (from === null || r.date < from) from = r.date;
    if (to === null || r.date > to) to = r.date;
  }
  const n = inCourse.length;
  return {
    n, makurare, sashi,
    makurarePct: n > 0 ? Math.round((makurare / n) * 100) : null,
    sashiPct: n > 0 ? Math.round((sashi / n) * 100) : null,
    reliable: n >= 30,
    from, to,
  };
}
