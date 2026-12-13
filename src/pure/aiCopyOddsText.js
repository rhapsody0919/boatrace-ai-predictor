/**
 * AI用にコピーの買い目の相談に添えるオッズの節（オーナー 2026-12-13: 予算と均等払戻を AI に計算させるのに要る）。
 * 値は押したときに /api/odds/live で取ったライブのオッズ。人気の順（低い順）に並べ、票0・値の無い組は省く。
 */

/** 券種 → /api/odds/live の page と data のキー（オッズ一覧タブの BET_TYPES と同じ対応） */
export const AI_COPY_ODDS_SOURCE = Object.freeze({
  trifecta: { page: "3t", key: "trifectaAll" },
  trio: { page: "3f", key: "trioAll" },
  exacta: { page: "2tf", key: "exactaAll" },
  quinella: { page: "2tf", key: "quinellaAll" },
  win: { page: "tf", key: "win" },
});

const timeOf = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
};

/**
 * @param {{t: Function, ticketLabel: string, odds: {data: Record<string, unknown>|null, fetchedAt?: string}|null}} args
 * @returns {string} オッズの節（取れなかったときは、取れなかったと書いた節。AI が推測で人気を作らないように）
 */
export function buildAiCopyOddsSection({ t, ticketLabel, odds }) {
  const pairs = Object.entries(odds?.data ?? {})
    .filter(([, v]) => typeof v === "number" && v > 0)
    .sort((a, b) => a[1] - b[1]);
  const time = odds?.fetchedAt ? timeOf(odds.fetchedAt) : null;
  if (pairs.length === 0 || !time) return t("aiCopy.oddsUnavailable", { ticket: ticketLabel });
  const list = pairs.map(([combo, v]) => `${combo} ${v.toFixed(1)}`).join(" / ");
  return `${t("aiCopy.oddsHeading", { ticket: ticketLabel, time })}\n${list}`;
}
