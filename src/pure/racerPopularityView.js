/**
 * 「人気と実際の勝ち数」の画面の形。RPC get_racer_popularity_record の応答（列の名前）を知るのはここだけ。
 * 設計: docs/design/racer-popularity-record/design.md
 */

// 「?」の文。前半・後半の4つの数は固定の集計（2026/9/29〜12/31、全選手）の値で、欄の期間とは連動しない
const fixedSample = (target, first, second) =>
  `( )内は、締切時の3連単オッズがあるレースだけで、確率を走ごとに足した数です。2026/9/29〜12/31の全選手を前後半に分けた集計では、` +
  `前半に${target}の数が( )内を上回った上位2割の差は1走あたり+${first}pt、後半は+${second}ptでした`;

/** 出走表の行ごとの「?」 */
export const POPULARITY_ROW_HINTS = {
  win: fixedSample("1着", "8.4", "0.7"),
  top3: fixedSample("3着以内", "11.4", "1.1"),
};

/** 選手ページの「?」（小見出しで分ける） */
export const POPULARITY_CARD_HINT = {
  reading: "締切時の3連単オッズがあるレースで、その確率を走ごとに足した数。返還（F・L・欠場）の艇は除いて合わせ直します",
  verified:
    "2026/9/29〜12/31の全選手。前半に上回った上位2割の差（1走あたり）は、1着+8.4pt→後半+0.7pt、3着以内+11.4pt→+1.1pt",
};

/**
 * @param {Array<object>|null|undefined} rows RPC の行（選手ごとに1行。集計の行が無ければ period_start が null）
 * @returns {null | {counted: false} | {counted: true, start: string, end: string, byRacer: Map<number, {runs: number, wins: number, winExp: number, top3: number, top3Exp: number}>}}
 *   null はまだ読めていない。counted: false は読めたが集計の行が無い（期間がそろっていない）
 */
export function toPopularityView(rows) {
  if (!rows) return null;
  const first = rows[0];
  if (!first?.period_start || !first?.period_end) return { counted: false };
  return {
    counted: true,
    start: first.period_start,
    end: first.period_end,
    byRacer: new Map(
      rows.map((r) => [
        Number(r.racer_id),
        { runs: Number(r.runs), wins: Number(r.wins), winExp: Number(r.win_exp), top3: Number(r.top3), top3Exp: Number(r.top3_exp) },
      ]),
    ),
  };
}

const parts = (date) => date.split("-").map(Number);
const monthDay = (date) => parts(date).slice(1).join("/");
const full = (date) => parts(date).join("/");

/** 表の行の名前の下（年は省く） */
export const shortPeriod = ({ start, end }) => `${monthDay(start)}〜${monthDay(end)}`;

/** 札の期間。同じ年なら終わりの年を省く（承認した見本の形） */
export const longPeriod = ({ start, end }) =>
  `${full(start)}〜${parts(start)[0] === parts(end)[0] ? monthDay(end) : full(end)}`;
