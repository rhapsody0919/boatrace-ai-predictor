// 1着率の「N走中」が、使用開始日（入れ替え）からの日数では走れない数か。超えるなら入れ替え前の走を必ず含む。
// 上限 = (レースの日 − 使用開始日 の暦日 + 1) × 2（1日に1基が走る最大は2走）。日付は JST の暦日（YYYY-MM-DD）の文字をそのまま数え、
// 実行環境のタイムゾーンに左右されない。使用開始日・レースの日が読めない・レースの日が使用開始日より前のときは判定しない（false）
const MAX_RUNS_PER_DAY = 2;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const toUtcDay = (s) => {
  const m = typeof s === "string" ? DATE_RE.exec(s) : null;
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS : null;
};

/** 入れ替え後に走れる走の上限。判定できないときは null */
export function maxRunsSinceGeneration(generationStart, raceDate) {
  const start = toUtcDay(generationStart);
  const race = toUtcDay(raceDate);
  if (start === null || race === null || race < start) return null;
  return (race - start + 1) * MAX_RUNS_PER_DAY;
}

/** race_count が上限を超える（入れ替え前の走を必ず含む）か */
export function exceedsPostReplacementRuns(raceCount, generationStart, raceDate) {
  const max = maxRunsSinceGeneration(generationStart, raceDate);
  return max !== null && Number.isFinite(raceCount) && raceCount > max;
}
