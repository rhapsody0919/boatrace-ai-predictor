/**
 * /ai-prediction の「公開後の実績」の材料。設計: docs/design/ai-prediction-page/spec.md §4・「案Bの承認（2026-12-16）」。
 * 件数が少ないうちは率を大きく出さず「n件中m件」と Wilson の95%の幅を出す（data-scientist 12/16: 25件中17件の幅は 48〜83% で、
 * 公開前の率と区別できない）。比べる相手は、同じ線の公開前の率（アラートは見込み上位の選ばれた集団なので、全レースの平均ではない）。
 */
import { backtestRows } from "./aiPredictionPage.js";
import { OUTER_ALERT_PAST_PERIOD, OUTER_ALERT_WINDOW_DAYS } from "./outerAlertBands.js";

/** 率を大きく出す下限（目安、根拠は stat-findings 141行の幅 ±6pt）。30日たち、かつ艇ごとにこの件数を超えてから */
export const LIVE_MIN_DAYS = OUTER_ALERT_WINDOW_DAYS;
export const LIVE_MIN_N = 250;

const Z = 1.96;

/** Wilson の95%の幅（0〜1）。n が 0 なら null。hit が n を超える・負なら RangeError */
export function wilson95(n, hit) {
  if (!Number.isInteger(n) || !Number.isInteger(hit) || n < 0 || hit < 0 || hit > n) {
    throw new RangeError(`wilson95: 不正な件数 n=${n} hit=${hit}`);
  }
  if (n === 0) return null;
  const p = hit / n;
  const z2 = Z * Z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (Z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { lo: Math.max(0, center - half), hi: Math.min(1, center + half) };
}

/** 率を大きく出してよいか（日数と艇ごとの件数が足りたか） */
export const isRateReliable = ({ days, n }) => days >= LIVE_MIN_DAYS && n >= LIVE_MIN_N;

/** 公開前の期間の文字（"2024年1月〜2025年12月2日"。1日始まりは日を省く）。直書きせず OUTER_ALERT_PAST_PERIOD から作る */
export function pastPeriodText({ from, to } = OUTER_ALERT_PAST_PERIOD) {
  const f = (ymd) => {
    const [y, m, d] = ymd.split("-").map(Number);
    return `${y}年${m}月${d === 1 ? "" : `${d}日`}`;
  };
  return `${f(from)}〜${f(to)}`;
}

/** 同じ線の公開前の率（艇ごと、0〜1）。公開前の検証の表の合計から出す */
export function pastRates() {
  const out = {};
  for (const r of backtestRows()) if (r.total) out[r.boat] = r.hit / r.n;
  return out;
}

/**
 * 日ごとの要約（outer_alert_daily の行）から、日ごとの表と艇ごとの合計を作る。新しい日が先。
 * アラートの件数（alert_n・alert_top3）だけを使う（all_* は新人を含む母集団で合わない）。艇の値が欠けた行は RangeError。
 * @param {Array<{race_date:string, boats: Record<string, {alert_n:number, alert_top3:number}>}>} dailyRows
 * @param {number} [windowDays]
 */
export function liveSummary(dailyRows, windowDays = LIVE_MIN_DAYS) {
  const sorted = [...dailyRows].sort((a, b) => b.race_date.localeCompare(a.race_date)).slice(0, windowDays);
  const total = { 5: { n: 0, hit: 0 }, 6: { n: 0, hit: 0 } };
  const days = sorted.map((d) => {
    const row = { date: d.race_date };
    for (const boat of [5, 6]) {
      const b = d.boats?.[String(boat)];
      if (!b) throw new RangeError(`ai-prediction live: ${d.race_date} に ${boat}号艇の値が無い`);
      const n = Number(b.alert_n);
      const hit = Number(b.alert_top3);
      row[boat] = { n, hit };
      total[boat].n += n;
      total[boat].hit += hit;
    }
    return row;
  });
  const out = { dayCount: sorted.length, full: sorted.length >= windowDays, from: sorted.length ? sorted[sorted.length - 1].race_date : null, to: sorted.length ? sorted[0].race_date : null, days, boats: {} };
  for (const boat of [5, 6]) {
    const { n, hit } = total[boat];
    out.boats[boat] = {
      n,
      hit,
      rate: n > 0 ? hit / n : null,
      ci: wilson95(n, hit),
      reliable: isRateReliable({ days: sorted.length, n }),
    };
  }
  return out;
}
