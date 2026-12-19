/**
 * /ai-prediction の「当たった割合」の表の材料（outer_alert_daily.picks の日ごとの件数を足し、行と「つまり、〜」の1文を作る）。
 * 設計: docs/design/ai-prediction-page/db-draft.md、モック mock-redesign-2026-12-17。件数の定義は src/pure/aiTabPicks.js の先頭の注釈。
 *
 * 「つまり」の文は数字の直後に添える言い換えで、数字が言える範囲を超えない:
 *   - 比べる相手との差は、95%の幅（Wilson）が重ならないときだけ「上回る・下回る」と言い、重なるときは「同じくらい」と言う
 *   - 合計が30レース未満の行は割合を灰色にし、「まだ件数が少なく、良し悪しは言えません」とだけ言う（30は目安、根拠なし）
 *   - 当てずっぽうは、2連単30組・3連単120通りのどれが来てもでたらめに1つ選べば 1/30・1/120（結果の分布によらない）
 */
import { sumPicks } from "./aiTabPicks.js";
import { wilson95 } from "./aiPredictionLive.js";

export const MIN_N = 30;
/** 1日の件数がこれ未満の日は、画面で母数を添える（目安、根拠なし。全国の1日は通常150前後） */
const SMALL_DAY = 100;
const RANDOM = { exacta: 30, trifecta: 120 };

/** picks が足し合わせられる形か（形の違う行・古い版は飛ばす） */
const usable = (p) => p?.v === 1 && p.n > 0 && Array.isArray(p.exacta_rank) && Array.isArray(p.trifecta_rank) && p.fixed && p.fav && p.b1 && p.bins && p.mv;

/** 頻度の言い方: 半分以上は「10回のうちN回くらい」、未満は「N回に1回くらい」 */
export function freq(rate) {
  if (rate >= 0.5) return `10回のうち${Math.round(rate * 10)}回くらい`;
  return `${Math.round(1 / rate)}回に1回くらい`;
}

/** 当たった割合 k/n が、比べる相手（割合 base。1号艇なら件数 baseHit つき）と比べてどうか: "above" | "below" | "same" */
export function compareTo(n, hit, base, baseHit) {
  const a = wilson95(n, hit);
  const b = baseHit == null ? { lo: base, hi: base } : wilson95(n, baseHit);
  if (a.lo > b.hi) return "above";
  if (a.hi < b.lo) return "below";
  return "same";
}

const REL = { above: "を上回っています", below: "を下回っています", same: "と同じくらいです" };

/** 数字を使わない1文（数字は freq の中の頻度だけ）。n が足りない・一度も当たっていないときもその旨を言う */
export function tsumari({ subject, n, hit, vs, rel }) {
  if (n < MIN_N) return "つまり、まだ件数が少なく、良し悪しは言えません。";
  if (hit === 0) return "つまり、この期間では一度も当たっていません。";
  return `つまり、${subject.replace("{freq}", freq(hit / n))}、${vs}${REL[rel]}。`;
}

const FAV = [["win", "1着", "1着"], ["top2", "2着以内", "2着以内"], ["top3", "3着以内", "3着以内"]];

/** 表の行を作る。total は sumPicks の結果 */
function rowsOf(t) {
  const n = t.n;
  const fav = FAV.map(([k, label, where]) => {
    const hit = t.fav[k];
    const base = t.b1[k];
    return {
      key: `fav-${k}`, label: `本命の${label}`, hit, n, grey: n < MIN_N,
      versus: [{ label: "1号艇を選び続けた場合", hit: base, n }],
      text: tsumari({ subject: `本命は{freq}${where}に来ていて`, n, hit, vs: "1号艇を選び続けた場合", rel: compareTo(n, hit, null, base) }),
    };
  });
  const combo = (key, label, name, hit, size, fixedHit, fixedLabel, noun) => {
    const base = 1 / size;
    return {
      key, label, hit, n, grey: n < MIN_N,
      versus: [{ label: `当てずっぽう（${size}${noun}から1つ）`, hit: null, n, rate: base }, { label: `${fixedLabel}を選び続けた場合`, hit: fixedHit, n }],
      text: tsumari({ subject: `見込み最大の${name}は{freq}当たっていて`, n, hit, vs: `でたらめに選んだ場合（${size}${noun}に1つ当たる）`, rel: compareTo(n, hit, base) }),
    };
  };
  return [
    ...fav,
    combo("exacta", "AI見込み最大の2連単1組", "2連単", t.exacta_rank[0], RANDOM.exacta, t.fixed.exacta12, "1-2", "組"),
    combo("trifecta", "AI見込み最大の3連単1通り", "3連単", t.trifecta_rank[0], RANDOM.trifecta, t.fixed.trifecta123, "1-2-3", "通り"),
  ];
}

/**
 * @param {Array<{race_date: string, picks: object|null}>} dailyRows outer_alert_daily の行
 * @returns {null | { from: string, to: string, days: number, n: number, small: {date: string, n: number}[], versions: Record<string, number>, rows: object[] }}
 *   使える行が無ければ null。small は件数の少ない日 {date, n}（画面で母数を添える）
 */
export function picksView(dailyRows) {
  const days = dailyRows.filter((d) => usable(d.picks)).sort((a, b) => a.race_date.localeCompare(b.race_date));
  if (days.length === 0) return null;
  const t = sumPicks(days.map((d) => d.picks));
  return {
    from: days[0].race_date,
    to: days[days.length - 1].race_date,
    days: days.length,
    n: t.n,
    small: days.filter((d) => d.picks.n < SMALL_DAY).map((d) => ({ date: d.race_date, n: d.picks.n })),
    versions: t.mv,
    rows: rowsOf(t),
  };
}
