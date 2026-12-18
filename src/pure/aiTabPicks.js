/**
 * AI予想タブの朝の見込みが、実際にどのくらい当たったかの日ごとの件数（outer_alert_daily.picks。docs/design/ai-prediction-page/db-draft.md）。
 * 日を足し合わせられる件数だけを持ち、割合は画面が足してから出す。定義:
 *   - 数えるレース: 予想の行があり、結果が確定したレース（呼び手が除く物を除いて渡す。返還・欠場・1〜3着がそろわないレースは入れない）
 *   - 本命 fav: p_win が最大の艇（2着以内・3着以内も同じ艇で数える。画面の太字は列ごとに最大の艇なので、表の札は「本命＝1着の見込み最大の艇」と書く）（同じ値は艇番の小さい方。argmaxBoat）。1着・2着以内・3着以内に入ったレース数
 *   - 1号艇 b1: 同じレースで1号艇が 1着・2着以内・3着以内に入ったレース数（「1号艇を選び続けた場合」）
 *   - 2連単 exacta_rank: 実際の 1着-2着 が、見込みの高い順（p_trifecta を3着で足し合わせた値。同じ値は辞書順）で k 位だったレース数（k=1..10）
 *   - 3連単 trifecta_rank: 実際の 1着-2着-3着 が、p_trifecta の高い順（同じ値は辞書順）で k 位だったレース数（k=1..10）
 *   - 固定の組 fixed: 1-2・1-2-3 を選び続けた場合に当たったレース数（2連単・3連単の「でたらめ」以外の比べる相手）
 *   - 版 mv: model_version ごとのレース数（期間の途中で版が変わったとき、画面が混ざりを知らせる）
 *   - 帯の psum: 帯の中の見込みの合計（帯の平均の見込み＝psum/n。「見込みどおりならここ」の線は平均で引く）
 *   - 帯 bins: 6艇すべて（新人を含む）の見込み（win=p_win・top2=p_top2・top3=p_top3）を整数%に丸め、5%刻みの20帯に数える。n は艇数、hit は実際に入った艇数
 * 同着は finish_order の並びのまま（先に書かれた艇が上）。画面の本命・2連単の選び方と同じ関数（outerAlertTrifecta.js）を使う
 */
import { TRIFECTA_ORDER, argmaxBoat, firstSecondMatrix, rankedTrifecta } from "./outerAlertTrifecta.js";

export const PICKS_VERSION = 1;
export const RANK_DEPTH = 10;
export const BIN_COUNT = 20;
const KINDS = ["win", "top2", "top3"];
const NEED = { win: 1, top2: 2, top3: 3 };

/** 艇の着（finish_order の中の位置）。無ければ null */
function posOf(finishOrder, boat) {
  const i = finishOrder.indexOf(boat);
  return i >= 0 ? i + 1 : null;
}

const zeros = (n) => Array.from({ length: n }, () => 0);
const hits3 = () => ({ win: 0, top2: 0, top3: 0 });

/** 何も数えていない picks（足し合わせの元） */
export function emptyPicks() {
  return {
    v: PICKS_VERSION,
    n: 0,
    fav: hits3(),
    b1: hits3(),
    exacta_rank: zeros(RANK_DEPTH),
    trifecta_rank: zeros(RANK_DEPTH),
    fixed: { exacta12: 0, trifecta123: 0 },
    mv: {},
    bins: Object.fromEntries(KINDS.map((k) => [k, { n: zeros(BIN_COUNT), hit: zeros(BIN_COUNT), psum: zeros(BIN_COUNT) }])),
  };
}

/** 見込み（0〜1）の帯の添字（0〜19）。整数%に丸めてから5%ごと（画面の丸めと同じ。1.0 は最後の帯） */
export function binOf(p) {
  if (typeof p !== "number" || !Number.isFinite(p) || p < 0 || p > 1) throw new RangeError(`見込みが0〜1の数でない: ${p}`);
  return Math.min(BIN_COUNT - 1, Math.floor(Math.round(p * 100) / 5));
}

/** 2連単の見込みの高い順（30組、同じ値は辞書順）。[[1着,2着], …] */
function rankedExacta(pTrifecta) {
  const m = firstSecondMatrix(pTrifecta);
  const pairs = [];
  for (const [i, j] of TRIFECTA_ORDER) if (!pairs.some(([a, b]) => a === i && b === j)) pairs.push([i, j]);
  return pairs
    .map(([i, j], n) => ({ i, j, n, p: m[i - 1][j - 1] }))
    .sort((x, y) => y.p - x.p || x.n - y.n)
    .map(({ i, j }) => [i, j]);
}

/** 1レースぶんを out に足す（本命と1号艇） */
function addPicks(out, finishOrder, p) {
  const fav = argmaxBoat(p.p_win);
  for (const k of KINDS) {
    for (const [target, boat] of [[out.fav, fav], [out.b1, 1]]) {
      const pos = posOf(finishOrder, boat);
      if (pos != null && pos <= NEED[k]) target[k] += 1;
    }
  }
}

/** 実際の並びが見込みの k 位（k ≤ RANK_DEPTH）だったレースを数える（2連単・3連単） */
function addRanks(out, finishOrder, pTrifecta) {
  const [w, j, k] = finishOrder;
  const exactaAt = rankedExacta(pTrifecta).findIndex(([a, b]) => a === w && b === j);
  if (exactaAt >= 0 && exactaAt < RANK_DEPTH) out.exacta_rank[exactaAt] += 1;
  const trifectaAt = rankedTrifecta(pTrifecta).findIndex(({ combo: [a, b, c] }) => a === w && b === j && c === k);
  if (trifectaAt >= 0 && trifectaAt < RANK_DEPTH) out.trifecta_rank[trifectaAt] += 1;
}

/** 6艇の見込みを帯に数える（n は艇数、hit は実際に入った艇数） */
function addBins(out, finishOrder, p) {
  const values = { win: p.p_win, top2: p.p_top2, top3: p.p_top3 };
  for (const kind of KINDS) {
    if (!Array.isArray(values[kind]) || values[kind].length !== 6) throw new RangeError(`p_${kind} が6艇の配列でない`);
    values[kind].forEach((v, n) => {
      const bin = binOf(v);
      const pos = posOf(finishOrder, n + 1);
      out.bins[kind].n[bin] += 1;
      out.bins[kind].psum[bin] += v;
      if (pos != null && pos <= NEED[kind]) out.bins[kind].hit[bin] += 1;
    });
  }
}

/**
 * 1日分の picks（純関数）
 * @param {{ finishOrder: (number|null)[], prediction: {p_win:number[], p_top2:number[], p_top3:number[], p_trifecta:number[]} }[]} races
 *   数えるレース。finishOrder は着順の艇番（頭の3つがそろっていること）
 */
export function picksOfDay(races) {
  const out = emptyPicks();
  for (const { finishOrder, prediction: p } of races) {
    if (!Array.isArray(finishOrder) || finishOrder.slice(0, 3).some((b) => b == null)) throw new RangeError("1〜3着がそろわないレースは数えない");
    out.n += 1;
    addPicks(out, finishOrder, p);
    addRanks(out, finishOrder, p.p_trifecta);
    addBins(out, finishOrder, p);
    out.fixed.exacta12 += finishOrder[0] === 1 && finishOrder[1] === 2 ? 1 : 0;
    out.fixed.trifecta123 += finishOrder[0] === 1 && finishOrder[1] === 2 && finishOrder[2] === 3 ? 1 : 0;
    if (p.model_version != null) out.mv[p.model_version] = (out.mv[p.model_version] ?? 0) + 1;
  }
  return out;
}

/** 日ごとの picks を足し合わせる（純関数。画面が期間の合計を出す）。形の違う行・null は呼び手が飛ばす */
export function sumPicks(list) {
  const add = (a, b) => a.map((x, i) => x + b[i]);
  return list.reduce((acc, d) => ({
    v: PICKS_VERSION,
    n: acc.n + d.n,
    fav: Object.fromEntries(KINDS.map((k) => [k, acc.fav[k] + d.fav[k]])),
    b1: Object.fromEntries(KINDS.map((k) => [k, acc.b1[k] + d.b1[k]])),
    exacta_rank: add(acc.exacta_rank, d.exacta_rank),
    trifecta_rank: add(acc.trifecta_rank, d.trifecta_rank),
    fixed: { exacta12: acc.fixed.exacta12 + d.fixed.exacta12, trifecta123: acc.fixed.trifecta123 + d.fixed.trifecta123 },
    mv: Object.entries(d.mv).reduce((m, [v, c]) => ({ ...m, [v]: (m[v] ?? 0) + c }), acc.mv),
    bins: Object.fromEntries(KINDS.map((k) => [k, { n: add(acc.bins[k].n, d.bins[k].n), hit: add(acc.bins[k].hit, d.bins[k].hit), psum: add(acc.bins[k].psum, d.bins[k].psum) }])),
  }), emptyPicks());
}
