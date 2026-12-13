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

// 公式の書き方に合わせる: 単勝は「1号艇」、順番の無い券種（3連複・2連複）は「1=2=3」。順番のある券種は「1-2-3」のまま
const UNORDERED = new Set(["trio", "quinella"]);
const comboLabel = (t, ticket, combo) =>
  ticket === "win"
    ? t("aiCopy.oddsBoat", { boat: combo })
    : UNORDERED.has(ticket)
      ? combo.replaceAll("-", "=")
      : combo;
const PER_LINE = 10; // 全文を開いて人が読むときに塊にならないよう、10組ごとに改行（AI の読みには関わらない）

/**
 * @param {{t: Function, ticket: string, odds: {data: Record<string, unknown>|null, fetchedAt?: string, final?: boolean}|null}} args
 * @returns {string} オッズの節（取れなかったときは、取れなかったと書いた節。AI が推測で人気を作らないように）
 */
export function buildAiCopyOddsSection({ t, ticket, odds }) {
  const ticketLabel = t(`aiCopy.betsTicket${ticket.charAt(0).toUpperCase()}${ticket.slice(1)}`);
  const pairs = Object.entries(odds?.data ?? {})
    .filter(([, v]) => typeof v === "number" && v > 0)
    .sort((a, b) => a[1] - b[1]);
  const time = odds?.fetchedAt ? timeOf(odds.fetchedAt) : null;
  if (pairs.length === 0 || !time) return t("aiCopy.oddsUnavailable", { ticket: ticketLabel });
  const items = pairs.map(([combo, v]) => `${comboLabel(t, ticket, combo)} ${v.toFixed(1)}`);
  const lines = [];
  for (let i = 0; i < items.length; i += PER_LINE) lines.push(items.slice(i, i + PER_LINE).join(" / "));
  // 締切の後は公式の締切時のオッズ（final）で、もう変わらない
  const heading = t(odds.final ? "aiCopy.oddsHeadingFinal" : "aiCopy.oddsHeading", { ticket: ticketLabel, time });
  return `${heading}\n${lines.join("\n")}`;
}
