/**
 * /ai-prediction の「当たった割合」の表の材料（outer_alert_daily.picks の日ごとの件数を足し、行を作る）。
 * 設計: docs/design/ai-prediction-page/db-draft.md、モック mock-redesign-2026-12-17。件数の定義は src/pure/aiTabPicks.js の先頭の注釈。
 *
 * 数字の直後の「つまり、〜」の文は出さない（オーナー 12/20: ユーザーの困りごとを解決しない）。灰色は30レース未満（30は目安、根拠なし）。
 * 当てずっぽうは、2連単30組・3連単120通りのどれが来てもでたらめに1つ選べば 1/30・1/120（結果の分布によらない）
 */
import { sumPicks } from "./aiTabPicks.js";
import { OUTER_ALERT_WINDOW_DAYS } from "./outerAlertBands.js";

export const MIN_N = 30;
/** 1日の件数がこれ未満の日は、画面で母数を添える（目安、根拠なし。全国の1日は通常150前後） */
const SMALL_DAY = 100;
const RANDOM = { exacta: 30, trifecta: 120 };

/** picks が足し合わせられる形か（形の違う行・古い版は飛ばす） */
const usable = (p) => p?.v === 1 && p.n > 0 && Array.isArray(p.exacta_rank) && Array.isArray(p.trifecta_rank) && p.fixed && p.fav && p.b1 && p.bins && p.mv;

/** 割合の字: 10%未満は小数1桁（3連単・当てずっぽうの差が見えるように） */
export const pctOf = (x) => (x === 0 ? "0%" : x < 0.1 ? `${(x * 100).toFixed(1)}%` : `${Math.round(x * 100)}%`);

const FAV = [["win", "1着"], ["top2", "2着以内"], ["top3", "3着以内"]];
const ONE = "1号艇を選び続けた場合";

/** 表の行を作る。total は sumPicks の結果 */
function rowsOf(t) {
  const n = t.n;
  const fav = FAV.map(([k, where]) => ({
    key: `fav-${k}`, label: `本命の${where}`, hit: t.fav[k], n, grey: n < MIN_N,
    versus: [{ label: ONE, hit: t.b1[k], n }],
  }));
  const combo = (key, name, hit, size, fixedHit, fixedName, noun) => {
    const base = 1 / size;
    const fixed = `${fixedName}を選び続けた場合`;
    return {
      key, label: `AIの見込み最大の${name}`, hit, n, grey: n < MIN_N,
      versus: [{ label: `無作為に選んだ場合（${size}${noun}から1つ）`, hit: null, n, rate: base }, { label: fixed, hit: fixedHit, n }],
    };
  };
  return [
    ...fav,
    combo("exacta", "2連単1組", t.exacta_rank[0], RANDOM.exacta, t.fixed.exacta12, "1-2", "組"),
    combo("trifecta", "3連単1通り", t.trifecta_rank[0], RANDOM.trifecta, t.fixed.trifecta123, "1-2-3", "通り"),
  ];
}

/**
 * @param {Array<{race_date: string, picks: object|null}>} dailyRows outer_alert_daily の行（新しい順に windowDays 行だけ使う）
 * @param {number} [windowDays]
 * @returns {null | { from: string, to: string, days: number, n: number, small: {date: string, n: number}[], versions: Record<string, number>, rows: object[] }}
 *   使える行が無ければ null。small は件数の少ない日 {date, n}（画面で母数を添える）
 */
export function picksView(dailyRows, windowDays = OUTER_ALERT_WINDOW_DAYS) {
  // 公開後の実績（liveSummary）と同じ窓: 新しい順に windowDays 行を取ってから、picks が使える日だけを数える（欠けた日は日数が減る）
  const windowed = [...dailyRows].sort((a, b) => b.race_date.localeCompare(a.race_date)).slice(0, windowDays);
  const days = windowed.filter((d) => usable(d.picks)).sort((a, b) => a.race_date.localeCompare(b.race_date));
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
