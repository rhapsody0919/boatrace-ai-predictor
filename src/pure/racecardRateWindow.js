/**
 * 公式の出走表の勝率・2連率・3連率の集計の窓（公式「本サイトについて」の「出走表 勝率 2連率 3連率 算出期間」）。
 * - 全国: 節の初日の月を含む過去6か月（その月の5か月前の1日から。今節の成績は含まない）
 * - 当地: 節の初日の月の24か月前の年の1月1日から、前検日の前日まで（今節の成績は含まない）
 * 公式の期（5/1〜10/31・11/1〜4/30）とは違い、節の初日に固まる。K ファイルから数えた値と、
 * 芦屋 2026-12-01 1R・戸田 2026-12-11 1R の12艇で一致した（official-data-spec 2026-12-12）。
 * 出走回数は出走表に載らないので、ここでは窓の始まりだけを返す。
 */

const pad2 = (n) => String(n).padStart(2, "0");

/**
 * @param {string} meetStart 節の初日 YYYY-MM-DD
 * @returns {{ nationalFrom: string, localFrom: string } | null} どちらも YYYY-MM-DD
 */
export function racecardRateWindowOf(meetStart) {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(meetStart ?? "");
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  // 月を 0 起点の通し番号にして5か月戻す（年をまたぐ）
  const serial = year * 12 + (month - 1) - 5;
  const nationalFrom = `${Math.floor(serial / 12)}-${pad2((serial % 12) + 1)}-01`;
  return { nationalFrom, localFrom: `${year - 2}-01-01` };
}
