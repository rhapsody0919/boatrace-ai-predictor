import { buildPeriodRows } from "../../pure/racerOfficialPeriodStats.js";
import { winRateAxis } from "../../utils/chartDomain";

// 率は公式の期別の表と同じく小数1桁で切り捨てる（RacerOfficialStats.jsx の pct と同じ書き方）
const pct = (v) => `${(Math.floor(v * 10 + 1e-9) / 10).toFixed(1)}%`;

/**
 * 期ごとの推移の図で切り替える指標（オーナー 2026-12-02「線を1着率、2連率、3連率・ST を見られるように」）。
 * 値は公式の期別成績（racer_period_stats）から。1着率は公式の1着回数÷出走を当サイトで割った値。
 * 平均ST は小さいほど速いので、縦軸を逆にして上を速くする（inverted）
 */
export const TREND_METRICS = Object.freeze([
  { key: "winRate", name: "勝率", fmt: (v) => v.toFixed(2) },
  { key: "firstRate", name: "1着率", fmt: pct },
  { key: "top2Rate", name: "2連対率", fmt: pct },
  { key: "top3Rate", name: "3連対率", fmt: pct },
  { key: "avgSt", name: "平均ST", fmt: (v) => v.toFixed(2), inverted: true },
]);

export const metricOf = (key) =>
  TREND_METRICS.find((m) => m.key === key) ?? TREND_METRICS[0];

// 「2025/11/01〜2026/04/30」→「25年11月〜」（成績を集め始めた月。初心者が期の呼び名を読めなくても月で読める）
const fromLabel = (range) => {
  const m = /^\d{2}(\d{2})\/(\d{2})/.exec(range ?? "");
  return m ? `${m[1]}年${Number(m[2])}月〜` : "";
};

// 折れ線の入力。古い期から順に左→右。出走0の期は値が null のまま段を置かない
export const buildChartData = (periodRows) =>
  [...periodRows].reverse().map((r) => ({
    key: r.key,
    label: r.label,
    range: r.range,
    from: fromLabel(r.range),
    winRate: r.winRate,
    firstRate: r.starts > 0 ? (r.firsts / r.starts) * 100 : null,
    top2Rate: r.top2Rate,
    top3Rate: r.top3Rate,
    avgSt: r.avgSt,
    starts: r.starts,
  }));

export const chartRates = (chartData) =>
  chartData.map((d) => d.winRate).filter((v) => v !== null);

// 率（%）の縦軸。10 刻みの等間隔で、値の上下に1目盛りの余白（0〜100 に収める）
function percentAxis(values) {
  const lo = Math.max(0, Math.floor(Math.min(...values) / 10) * 10 - 10);
  const hi = Math.min(100, Math.ceil(Math.max(...values) / 10) * 10 + 10);
  const step = hi - lo > 60 ? 20 : 10;
  const top = Math.min(100, lo + Math.ceil((hi - lo) / step) * step);
  const ticks = [];
  for (let v = lo; v <= top; v += step) ticks.push(v);
  return { domain: [lo, top], ticks };
}

// 平均ST の縦軸。0.01 か 0.02 刻み（百分の一の整数で数えて浮動小数の端数を出さない）。domain を [遅い, 速い] にして上を速くする
function stAxis(values) {
  const lo = Math.floor(Math.min(...values) * 100 + 1e-9) - 1;
  const hi = Math.ceil(Math.max(...values) * 100 - 1e-9) + 1;
  const step = hi - lo > 6 ? 2 : 1;
  const top = lo + Math.ceil((hi - lo) / step) * step;
  const ticks = [];
  for (let v = top; v >= lo; v -= step) ticks.push(v / 100);
  return { domain: [top / 100, lo / 100], ticks };
}

/**
 * 指標ごとの縦軸（目盛りは等間隔）。値が1つも無ければ null（図を出さない）
 * @param {object[]} chartData buildChartData の値
 * @param {string} key TREND_METRICS の key
 */
export function trendAxis(chartData, key) {
  const values = chartData.map((d) => d[key]).filter((v) => v != null);
  if (values.length === 0) return null;
  if (key === "winRate") return winRateAxis(values);
  if (key === "avgSt") return stAxis(values);
  return percentAxis(values);
}

/**
 * 成績・調子の欄の「勝率の推移（公式の期ごと）」の段の入力（P-12・P-21 を1つに、オーナー 2026-11-27）。
 * 期が2つ以上あり、出走のある期が1つでもあるときだけ中身を返す（無ければ空。図を出さず、PC の2列の並びにもしない）
 * @param {object[]|null|undefined} rows racer_period_stats の行
 */
export function winRateStepsData(rows) {
  const chartData = buildChartData(buildPeriodRows(rows ?? []));
  const rates = chartRates(chartData);
  if (chartData.length < 2 || rates.length === 0)
    return { chartData: [], rateAxis: null };
  return { chartData, rateAxis: winRateAxis(rates) };
}

/** 選手ページの「進入コース別成績（公式）」の節の印。/my の「詳しく →」がここへ飛ぶ（useHashLanding） */
export const RACER_COURSE_SECTION_ID = "racer-course-section";
