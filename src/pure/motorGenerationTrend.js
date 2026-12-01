/**
 * モーターの推移の線（今の世代＝会場の入れ替えの後だけ。オーナー 2026-11-25 承認のモック改訂2）。
 * 2連率・3連率は公式の累積（race_entries.motor_2rate/3rate、節ごとに変わる）を節の初日の点で描く。
 * 直近 N 走の窓の率は公式と当てる力が同じで、上下の7〜9割が偶然なので描かない。
 * 展示タイムは直近30走の平均（24走から）。根拠は docs/design/indicator-parts/analysis/motor-trend-window.md
 */

import { finishRates } from "./motorFinishRates.js";

// 描き始めの走数（目安。偶然の幅 ±21pt の N20 に合わせた。閾値に折れ目は無い）
export const MOTOR_RATE_MIN_RUNS = 20;
export const MOTOR_EXHIBITION_WINDOW = 30;
export const MOTOR_EXHIBITION_MIN_RUNS = 24;
// 前の走からこの日数以上あいたら別の節とみなす（同じ会場の節は続けて開かれない日が挟まる）
const MEET_GAP_DAYS = 2;

const RATE_KEY = { top2Rate: "motor2Rate", top3Rate: "motor3Rate" };
const dayOf = (date) => Date.parse(`${date}T00:00:00Z`) / 86400000;
const sortRuns = (runs) =>
  [...(runs ?? [])]
    .filter((r) => typeof r.raceId === "string" && typeof r.date === "string")
    .sort((a, b) => a.raceId.localeCompare(b.raceId));

const top1Before = (rows, n) => {
  const r = finishRates(rows.slice(0, n).map((x) => ({ finish: x.finish ?? null, counted: x.counted === true })));
  return { value: r.rate1, runs: r.runs };
};

/**
 * 1基の走を節に分ける。日があくか、公式の率が変わった所で区切る
 * @param {Array<{raceId:string,date:string,motor2Rate:number|null,motor3Rate:number|null}>} runs
 * @returns {Array<{start:string, runsBefore:number, first:Object}>}
 */
export function motorMeets(runs) {
  const rows = sortRuns(runs);
  const meets = [];
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    const isNew =
      !prev ||
      dayOf(r.date) - dayOf(prev.date) >= MEET_GAP_DAYS ||
      r.motor2Rate !== prev.motor2Rate ||
      r.motor3Rate !== prev.motor3Rate;
    if (isNew) meets.push({ start: r.date, runsBefore: i, first: r });
  });
  return meets;
}

/**
 * 公式の2連率・3連率の節ごとの点。前の節までの走数が minRuns に満たない節は描かない。
 * 右の端は today まで最後の値を延ばす（今の節の値は出走表と同じ）
 * @param {Array<Object>} runs 1基の今の世代の走（1走1行）
 * @param {"top1Rate"|"top2Rate"|"top3Rate"} metric 1着率は当サイトが着順から出す（走に finish・counted が要る）
 * @param {{today:string, minRuns?:number}} opts
 * @returns {Array<{date:string, value:number, runs:number, extended:boolean}>}
 */
export function motorRateTrend(runs, metric, { today, minRuns = MOTOR_RATE_MIN_RUNS }) {
  const key = RATE_KEY[metric];
  if (!key && metric !== "top1Rate") throw new Error(`モーターの推移を出さない指標: ${metric}`);
  // 1着率は公式に無いので、節の初日より前の走の着順から当サイトが出す（finishRates、欠場は分母に入れない。
  // オーナー 2026-12-01「モーター情報タブの中も1着率を選択できるようにしたい」。BOA-1743 と同じ数え方）
  const rows = sortRuns(runs);
  const valueOf = (m) => (key ? { value: m.first[key], runs: m.runsBefore } : top1Before(rows, m.runsBefore));
  const points = motorMeets(runs)
    .filter((m) => m.runsBefore >= minRuns)
    .map((m) => ({ date: m.start, ...valueOf(m), extended: false }))
    // 1着率は分母に入れた走（欠場等を除く）でも描き始めの走数に届いてから描く（「?」の「N走たまる前は描きません」と同じ。ファン評価 12/02）
    .filter((p) => typeof p.value === "number" && (key || p.runs >= minRuns));
  const last = points[points.length - 1];
  if (last && today > last.date) {
    points.push({ ...last, date: today, runs: key ? rows.length : last.runs, extended: true });
  }
  return points;
}

/**
 * 展示タイムの直近 window 走の平均。展示のある走が minRuns たまってから、日ごとに最後の値を1点。
 * field は平均する値: 画面はレース内の平均との差 "exhibitionDiff"（検証した値。オーナー 2026-11-25「B 差で作る」）。
 * 既定の "exhibitionTime"（秒）は 0 以下を除く。差は負もあるので数であれば使う
 * @returns {Array<{date:string, value:number, runs:number}>}
 */
export function motorExhibitionTrend(
  runs,
  { window = MOTOR_EXHIBITION_WINDOW, minRuns = MOTOR_EXHIBITION_MIN_RUNS, field = "exhibitionTime" } = {},
) {
  const rows = sortRuns(runs).filter((r) => typeof r[field] === "number" && (field !== "exhibitionTime" || r[field] > 0));
  const byDate = new Map();
  rows.forEach((r, i) => {
    if (i + 1 < minRuns) return;
    const w = rows.slice(Math.max(0, i + 1 - window), i + 1);
    const value = w.reduce((a, x) => a + x[field], 0) / w.length;
    byDate.set(r.date, { date: r.date, value, runs: i + 1 });
  });
  return [...byDate.values()];
}

/**
 * 展示タイムの差（exhibitionDiff）の、節ごとの点。検証（analyze.py の exh_r30）と同じ時点にそろえる:
 * 節の初日より前の直近 window 走（展示の無い走も数える）のうち、差のある走が minRuns 以上なら、その平均を節の初日の点にする。
 * 節の中では値を変えない。右の端は today まで最後の値を延ばす（公式の率の推移と同じ形）
 * @returns {Array<{date:string, value:number, runs:number, extended:boolean}>}
 */
export function motorExhibitionMeetTrend(
  runs,
  { today, window = MOTOR_EXHIBITION_WINDOW, minRuns = MOTOR_EXHIBITION_MIN_RUNS, field = "exhibitionDiff" },
) {
  const rows = sortRuns(runs);
  const points = motorMeets(rows).flatMap((m) => {
    const vals = rows.slice(Math.max(0, m.runsBefore - window), m.runsBefore).map((r) => r[field]).filter((v) => typeof v === "number");
    if (vals.length < minRuns) return [];
    return [{ date: m.start, value: vals.reduce((a, v) => a + v, 0) / vals.length, runs: m.runsBefore, extended: false }];
  });
  const last = points[points.length - 1];
  if (last && today > last.date) points.push({ ...last, date: today, runs: rows.length, extended: true });
  return points;
}

/**
 * 節の点の吹き出しの中身（オーナー 2026-11-25 承認のモック）。点の日に始まるその基の節の走から、乗った選手と着順を、
 * 会場の節（race_series）から期間・グレード・日数を取る。点の値（節の初日の公式の率）はその節に入る前までの累計で、
 * 選手と着順はその節の中の物
 * @param {Array<Object>} runs 1基の今の世代の走（racerName・finish つき）
 * @param {string} date 点の日（節の初日）
 * @param {Array<{start:string,end:string,days:number|null,grade:string|null,title:string|null}>} meets 会場の節
 * @param {{today?: string}} [opts] today はこのレースの日。節の終わりがこの日以降なら開催中（着順はここまでの分）
 * @returns {{start:string,end:string,days:number|null,grade:string|null,racerName:string|null,finishes:Array<number|null>,
 *   byDay:Array<{date:string, results:Array<number|string|null>}>, ongoing:boolean}|null}
 *   start は節のページ（/venue/会場/meet/初日）の初日。その日に始まる節が無ければ null。
 *   byDay は日ごとの着（公式の記号があれば記号を先に。BOA-576）。3連単の目に見えないよう日で区切って出すため
 */
export function motorMeetTip(runs, date, meets, { today = null } = {}) {
  const rows = sortRuns(runs);
  const all = motorMeets(rows);
  const k = all.findIndex((m) => m.start === date);
  if (k < 0) return null;
  const inMeet = rows.slice(all[k].runsBefore, all[k + 1]?.runsBefore ?? rows.length);
  const series = (meets ?? []).find((m) => m.start <= date && date <= m.end);
  const head = meetHeadOf(series, date, inMeet);
  return {
    ...head,
    racerName: inMeet.find((r) => r.racerName)?.racerName ?? null,
    // 名前と同じ走の級（そのレース時点）。無ければ null
    racerGrade: inMeet.find((r) => r.racerName)?.racerGrade ?? null,
    finishes: inMeet.map((r) => r.finish ?? null),
    byDay: resultsByDay(inMeet),
    ongoing: isOngoing(series, head, today),
  };
}

/**
 * 節ごとの優出・優勝（時系列の振り分け F-044）。節の中に優勝戦の走があれば優出、その走が1着（公式の記号が無いか「1」）なら優勝。
 * 件数が少ないので率の線にせず、節の点の印にする
 * @param {Array<{date:string, isFinal?:boolean, finish?:number|null, finishMark?:string|null}>} runs
 * @returns {Map<string, "win"|"final">} 節の初日 → 印（優勝戦を走っていない節は入らない）
 */
export function motorMeetFinals(runs) {
  const rows = sortRuns(runs);
  const meets = motorMeets(rows);
  const out = new Map();
  meets.forEach((m, k) => {
    const finals = rows.slice(m.runsBefore, meets[k + 1]?.runsBefore ?? rows.length).filter((r) => r.isFinal);
    if (finals.length === 0) return;
    out.set(m.start, finals.some(isWin) ? "win" : "final");
  });
  return out;
}

// 優勝戦の走が1着か。公式の記号（race_start_timings.finish_mark）は普通の着でも "1"〜"6" が入る（本番 11/28 で確かめた）。
// F・L・欠・転 等の記号の走は着順が入っていても1着に数えない（BOA-576）
const isWin = (r) => r.finish === 1 && (r.finishMark == null || r.finishMark === "1" || r.finishMark === "１");

// 開催中か。会場の節があれば終わりがこのレースの日以降。無ければ（節の行がまだ取れていない）、その基の最後の走が
// このレースの日かその前日なら開催中とみなす（走は前日まで続いている。ファン評価の再確認 11/25 の P2）
function isOngoing(series, head, today) {
  if (today === null) return false;
  if (series) return series.end >= today;
  return dayOf(today) - dayOf(head.end) <= 1;
}

// 会場の節（race_series）があれば期間・日数・グレードをそこから、無ければ走の日で期間を作る
function meetHeadOf(series, date, inMeet) {
  if (!series) return { start: date, end: inMeet[inMeet.length - 1].date, days: null, grade: null };
  return { start: series.start, end: series.end, days: series.days ?? null, grade: series.grade ?? null };
}

// 日ごとの着。公式の記号（F・欠 等）があれば着順より先に出す（BOA-576: F の艇が rank に入っていることがある）
function resultsByDay(inMeet) {
  const out = [];
  for (const r of inMeet) {
    const res = r.finishMark ?? r.finish ?? null;
    const last = out[out.length - 1];
    if (last && last.date === r.date) last.results.push(res);
    else out.push({ date: r.date, results: [res] });
  }
  return out;
}
