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

/** 頻度の言い方（数字は頻度の中だけ）: 0.95以上は「ほぼ毎回」、0.1以上は「10回のうちN回くらい」、未満は「N回に1回くらい」（20以上は5刻み・100以上は10刻みに丸める） */
export function freq(rate) {
  if (rate >= 0.95) return "ほぼ毎回";
  if (rate >= 0.1) return `10回のうち${Math.round(rate * 10)}回くらい`;
  const m = 1 / rate;
  const step = m >= 100 ? 10 : m >= 20 ? 5 : 1;
  return `${Math.round(m / step) * step}回に1回くらい`;
}

/** 割合の字: 10%未満は小数1桁（3連単・当てずっぽうの差が見えるように） */
export const pctOf = (x) => (x === 0 ? "0%" : x < 0.1 ? `${(x * 100).toFixed(1)}%` : `${Math.round(x * 100)}%`);

/** 当たった割合 k/n が、比べる相手（割合 base。1号艇・固定の組なら件数 baseHit つき）と比べてどうか: "above" | "below" | "same" */
export function compareTo(n, hit, base, baseHit) {
  const a = wilson95(n, hit);
  const b = baseHit == null ? { lo: base, hi: base } : wilson95(n, baseHit);
  if (a.lo > b.hi) return "above";
  if (a.hi < b.lo) return "below";
  return "same";
}

// 差は「幅が重ならないとき」だけ上下と言い、重なるときは「差ははっきりしません」（差が無いとは言わない）
const REL_MID = { above: "を上回っていて", below: "を下回っていて", same: "との差ははっきりせず" };
const REL_END = { above: "を上回っています", below: "を下回っています", same: "との差ははっきりしません" };

/**
 * 数字を使わない1文（数字は freq の中の頻度だけ）。versus は比べる相手 [{ label, rel }]（複数なら「、」でつなぎ、最後だけ文末の形）。
 * n が足りない・一度も当たっていないときもその旨を言う
 */
export function tsumari({ subject, n, hit, versus, period = "この期間では" }) {
  if (n < MIN_N) return "つまり、まだ件数が少なく、良し悪しは言えません。";
  if (hit === 0) return `つまり、${period}一度も当たっていません。`;
  const tail = versus.map((v, i) => `${v.label}${(i === versus.length - 1 ? REL_END : REL_MID)[v.rel]}`).join("、");
  return `つまり、${subject.replace("{freq}", freq(hit / n))}、${tail}。`;
}

const FAV = [["win", "1着"], ["top2", "2着以内"], ["top3", "3着以内"]];
const ONE = "1号艇を選び続けた場合";

/** 表の行を作る。total は sumPicks の結果 */
function rowsOf(t, when) {
  const n = t.n;
  const who = when ? `${when}の本命` : "本命";
  const fav = FAV.map(([k, where]) => ({
    key: `fav-${k}`, label: `本命の${where}`, hit: t.fav[k], n, grey: n < MIN_N,
    versus: [{ label: ONE, hit: t.b1[k], n }],
    text: tsumari({ subject: `${who}は{freq}${where}に来ていて`, period: when ? `${when}は` : undefined, n, hit: t.fav[k], versus: [{ label: ONE, rel: compareTo(n, t.fav[k], null, t.b1[k]) }] }),
  }));
  const combo = (key, name, hit, size, fixedHit, fixedName, noun) => {
    const base = 1 / size;
    const random = `無作為に選んだ場合（${freq(base)}）`;
    const fixed = `${fixedName}を選び続けた場合`;
    return {
      key, label: `AIの見込み最大の${name}`, hit, n, grey: n < MIN_N,
      versus: [{ label: `無作為に選んだ場合（${size}${noun}から1つ）`, hit: null, n, rate: base }, { label: fixed, hit: fixedHit, n }],
      text: tsumari({ subject: `AIの見込み最大の${name.replace(/1組|1通り/, "")}は{freq}当たっていて`, n, hit, versus: [{ label: random, rel: compareTo(n, hit, base) }, { label: fixed, rel: compareTo(n, hit, null, fixedHit) }] }),
    };
  };
  return [
    ...fav,
    combo("exacta", "2連単1組", t.exacta_rank[0], RANDOM.exacta, t.fixed.exacta12, "1-2", "組"),
    combo("trifecta", "3連単1通り", t.trifecta_rank[0], RANDOM.trifecta, t.fixed.trifecta123, "1-2-3", "通り"),
  ];
}

/**
 * @param {Array<{race_date: string, picks: object|null}>} dailyRows outer_alert_daily の行
 * @param {string} [when] 1日だけを見せる画面の期間語（「昨日」）。文の主語になり、「この期間」を置き換える
 * @returns {null | { from: string, to: string, days: number, n: number, small: {date: string, n: number}[], versions: Record<string, number>, rows: object[] }}
 *   使える行が無ければ null。small は件数の少ない日 {date, n}（画面で母数を添える）
 */
export function picksView(dailyRows, when) {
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
    rows: rowsOf(t, when),
  };
}
