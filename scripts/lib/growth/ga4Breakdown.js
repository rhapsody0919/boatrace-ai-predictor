/**
 * GA4 の日別の内訳の要求（google-detail-collect.js が ga4_breakdown.json に書く）。純関数だけ。
 *
 * 目的（PV 調査 2026-12-19 の確かめられなかったこと、オーナー 2026-12-20「対応して」）:
 *   - Direct の山が内部の閲覧か: Direct を端末・OS・市区町村で日ごとに分ける
 *   - iOS の ITP の影響: 全経路の新規・利用者を OS で日ごとに分ける
 * 取る物は数え（PV・sessions・利用者・新規）だけで、個人を指す軸（ID・IP）は取らない。
 * 数字は手元のファイルだけに出す（repo・PR・票・Slack に貼らない）。
 */

const DAY = 86400000;
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? "");

const exact = (fieldName, value) => ({ filter: { fieldName, stringFilter: { matchType: "EXACT", value } } });
const and = (...expressions) => ({ andGroup: { expressions } });

const METRICS = Object.freeze(["screenPageViews", "sessions", "activeUsers", "newUsers"]);

/** runReport の要求の一覧（name・dimensions・metrics・dimensionFilter）。どれも [date, 軸] */
export function ga4BreakdownQueries(host) {
  const direct = and(exact("hostName", host), exact("sessionDefaultChannelGroup", "Direct"));
  const all = exact("hostName", host);
  const q = (name, dim, dimensionFilter) => ({ name, dimensions: ["date", dim], metrics: [...METRICS], dimensionFilter });
  return [
    q("direct_by_device", "deviceCategory", direct),
    q("direct_by_os", "operatingSystem", direct),
    q("direct_by_city", "city", direct),
    q("all_by_os", "operatingSystem", all),
  ];
}

/**
 * 取る窓。from を渡せばそこから（過去分の取り直し。9月など）、無ければ endDate の dailyDays-1 日前から。
 * from は endDate 以前で、窓は maxDays 日を超えない（取り過ぎの歯止め）
 */
export function breakdownWindow(endDate, { from, dailyDays = 60, maxDays = 400 } = {}) {
  if (!isDate(endDate)) throw new Error(`endDate が日付でない: ${endDate}`);
  const start = from ?? new Date(Date.parse(`${endDate}T00:00:00Z`) - (dailyDays - 1) * DAY).toISOString().slice(0, 10);
  if (!isDate(start)) throw new Error(`--breakdown-from は YYYY-MM-DD: ${from}`);
  if (start > endDate) throw new Error(`--breakdown-from ${start} が末日 ${endDate} より後`);
  const days = (Date.parse(endDate) - Date.parse(start)) / DAY + 1;
  if (days > maxDays) throw new Error(`窓が ${days} 日で、上限 ${maxDays} 日を超える`);
  return { name: "breakdown", startDate: start, endDate };
}
