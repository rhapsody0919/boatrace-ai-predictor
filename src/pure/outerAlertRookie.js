/**
 * AI予想タブの新人の行の下に出す事実の1行（spec FR-4、オーナー決定 2026-12-10「事実の1行＋注」、
 * docs/design/outer-boats-alert/mock/approved.md の wording-editor を通した文）。月ごとは「N走中n回」（「n/N」は日付に読める、
 * docs/knowledge/number-wording.md 9行目・ファン評価 2026-12-12 の P1。依頼元の決定で 12/10 の「4/9」の形を改めた）。
 * 材料は rookie_daily の1行（runs_before＝前日までの記録上の走の数、monthly_top3＝[{ m: "YYYY-MM", n, top3 }]）。
 * 出すのはレースの日の月（前日までなので「途中」）と前の月だけ。走の無い月は出さない。
 */

const MONTH_RE = /^\d{4}-\d{2}$/;

/** "YYYY-MM-DD" の月と前の月（"YYYY-MM"） */
function monthsOf(raceDate) {
  const y = Number(raceDate.slice(0, 4));
  const m = Number(raceDate.slice(5, 7));
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) {
    throw new RangeError(`レースの日が YYYY-MM-DD でない: ${raceDate}`);
  }
  const [py, pm] = m === 1 ? [y - 1, 12] : [y, m - 1];
  const fmt = (a, b) => `${a}-${String(b).padStart(2, "0")}`;
  return { cur: fmt(y, m), prev: fmt(py, pm) };
}

function assertCount(x, what) {
  if (!Number.isInteger(x) || x < 0) {
    throw new RangeError(`${what} が0以上の整数でない: ${x}`);
  }
}

/**
 * @param {{ runs_before: number, monthly_top3: Array<{ m: string, n: number, top3: number }> }} rec
 * @param {string} raceDate JST の YYYY-MM-DD
 * @returns {string} 例「記録上84走・3着以内 12月途中 9走中4回・11月 31走中7回」
 */
export function rookieFactLine(rec, raceDate) {
  assertCount(rec.runs_before, "runs_before");
  if (!Array.isArray(rec.monthly_top3)) {
    throw new RangeError("monthly_top3 が配列でない");
  }
  const { cur, prev } = monthsOf(raceDate);
  const byMonth = new Map();
  for (const x of rec.monthly_top3) {
    if (!MONTH_RE.test(x.m)) throw new RangeError(`月が YYYY-MM でない: ${x.m}`);
    assertCount(x.n, "n");
    assertCount(x.top3, "top3");
    if (x.top3 > x.n) throw new RangeError(`${x.m} の top3 が n より多い`);
    byMonth.set(x.m, x);
  }
  const part = (m, suffix) => {
    const x = byMonth.get(m);
    return x && x.n > 0 ? `${Number(m.slice(5))}月${suffix} ${x.n}走中${x.top3}回` : null;
  };
  const months = [part(cur, "途中"), part(prev, "")].filter(Boolean);
  const head = `記録上${rec.runs_before}走`;
  return months.length ? `${head}・3着以内 ${months.join("・")}` : head;
}
