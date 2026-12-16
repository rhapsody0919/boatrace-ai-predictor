/**
 * 「展示と本番の合い方」の集計（オーナー 2026-12-16、docs/design/racer-exhibition-reliability/）。
 * 選手1人の直近90日の走を、展示のレース内順位で上位（1〜2位）と下位（5〜6位）に分け、それぞれの3着以内率を数える。
 * 「展示が当てになる」とは言わず事実だけを返す（1人90日の約50走では率の差の95%幅が約±34pt、data-scientist 2026-12-16。概算・未検証）。
 * 母数の線は全体30走以上・上位と下位は各10走以上（目安、根拠なし）。足りない側は率を null にして走数だけ返す。
 * 展示STは本番STとのズレの符号つき平均（本番−展示、正が「本番が遅め」）と絶対値の平均（既存の STのズレ src/utils/stDeviation.js と同じ）。
 */

// 片方が無い走は null（src/utils/stDeviation.js と同じ定義。pure は utils を読めないので同じ式を置く）
const stDeviation = (actual, exhibition) =>
  actual == null || exhibition == null ? null : Math.abs(Number(actual) - Number(exhibition));

/** 母数の線（目安、根拠なし）。全体と、上位・下位それぞれ */
export const MIN_RUNS_TOTAL = 30;
export const MIN_RUNS_PER_TIER = 10;
/** 順位を付けるのに要る展示タイムの艇数（5艇未満は順位が当てにならない。目安、根拠なし） */
const MIN_BOATS_FOR_RANK = 5;

/**
 * 同じレースの展示タイムから艇ごとの順位（小さいほど速い。同タイムは同順位で次を飛ばす=競技順位方式）。
 * 値のある艇が5艇未満なら空の Map。
 * @param {Map<number, number|null|undefined>} timeByBoat 艇番 → 展示タイム
 * @returns {Map<number, number>}
 */
export function exhibitionRanksOfRace(timeByBoat) {
  const points = [...timeByBoat].filter(
    ([, t]) => typeof t === "number" && Number.isFinite(t),
  );
  if (points.length < MIN_BOATS_FOR_RANK) return new Map();
  return new Map(
    points.map(([boat, t]) => [boat, points.filter(([, o]) => o < t).length + 1]),
  );
}

const EXCLUDED_MARKS = new Set(["F", "L", "欠"]);

const tierOf = (rank) => (rank <= 2 ? "upper" : rank >= 5 ? "lower" : null);

/**
 * @param {Array<{exhibitionRank: number|null, finishRank: number|null, finishMark?: string|null}>} runs 1走1行
 * @returns {{total: number, upper: {n: number, in3: number, rate: number|null}, lower: {n: number, in3: number, rate: number|null}}}
 *   total は順位と着順のある走（F・L・欠場を除く）。rate は 0〜1、母数の線に届かなければ null
 */
export function tierRatesOf(runs) {
  const used = runs.filter(
    (r) =>
      r.exhibitionRank != null &&
      r.finishRank != null &&
      !EXCLUDED_MARKS.has(r.finishMark ?? ""),
  );
  const tally = { upper: { n: 0, in3: 0 }, lower: { n: 0, in3: 0 } };
  for (const r of used) {
    const tier = tierOf(r.exhibitionRank);
    if (!tier) continue;
    tally[tier].n += 1;
    if (r.finishRank <= 3) tally[tier].in3 += 1;
  }
  const enough = used.length >= MIN_RUNS_TOTAL;
  const rate = ({ n, in3 }) => (enough && n >= MIN_RUNS_PER_TIER ? in3 / n : null);
  return {
    total: used.length,
    upper: { ...tally.upper, rate: rate(tally.upper) },
    lower: { ...tally.lower, rate: rate(tally.lower) },
  };
}

/**
 * 展示STと本番STのズレ。展示ST・本番STの片方が無い走（F・L・展示の F・L・欠場は呼び手が null にする）は数えない。
 * @param {Array<{exhibitionSt: number|null, startTiming: number|null}>} runs
 * @returns {{n: number, meanSigned: number|null, meanAbs: number|null}} 母数が30走未満なら平均は null
 */
export function stGapOf(runs) {
  const pairs = runs.filter((r) => stDeviation(r.startTiming, r.exhibitionSt) !== null);
  const n = pairs.length;
  if (n < MIN_RUNS_TOTAL) return { n, meanSigned: null, meanAbs: null };
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return {
    n,
    meanSigned: mean(pairs.map((r) => Number(r.startTiming) - Number(r.exhibitionSt))),
    meanAbs: mean(pairs.map((r) => stDeviation(r.startTiming, r.exhibitionSt))),
  };
}

/**
 * 表示中のレースより前の走だけで、上位・下位の3着以内率と ST のズレを数える（そのレース自身と後日の走は入れない。BOA-605 と同じ線）。
 * race_id は日付で始まる文字列なので、大小の比べで前後が分かる。
 * @param {Array<{raceId: string}>} runs
 * @param {string|null|undefined} beforeRaceId
 */
export function reliabilityViewOf(runs, beforeRaceId) {
  const past = beforeRaceId ? runs.filter((r) => r.raceId < beforeRaceId) : runs;
  return { tiers: tierRatesOf(past), st: stGapOf(past) };
}
