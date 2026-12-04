// ポイントランクのページの取得 fetchPointRank と取得の定数（USER_AGENT・FETCH_HEADERS・FETCH_TIMEOUT_MS）。scripts/daily/scrape-point-rank.js から字のまま移した（pointRankRun.js の fetch 部）。

import * as cheerio from "cheerio";
import { parsePointRankTable, parsePointRankAsOf } from "./pointRankParser.js";

const USER_AGENT =
  "BoatraceAIBot/1.0 (+https://github.com/rhapsody0919/boatrace-ai-predictor)";
const FETCH_HEADERS = {
  "User-Agent": USER_AGENT,
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "ja,en-US;q=0.7,en;q=0.3",
};

const FETCH_TIMEOUT_MS = 15000;

/**
 * 1会場分の得点率一覧を取得・パース
 * @returns {Promise<{kind: "error", message: string} | {kind: "none"} |
 *   {kind: "table", rows: Array<Object>}>}
 */
async function fetchPointRank(
  date,
  venueCode,
  { fetchImpl = fetch, attempts = 2, retryDelayMs = 3000 } = {},
) {
  const ymd = date.replace(/-/g, "");
  const jcd = String(venueCode).padStart(2, "0");
  const url = `https://www.boatrace.jp/owpc/pc/race/pointrank?jcd=${jcd}&hd=${ymd}`;

  // 一時的な失敗（5xx・タイムアウト）に備えて再試行する（既定は1回だけ再試行。Vercelは politeFetch が
  // バックオフ・再試行をするため、attempts: 1 で二重にしない）
  let lastError = "unknown";
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const res = await fetchImpl(url, {
        headers: FETCH_HEADERS,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
      } else {
        const $ = cheerio.load(await res.text());
        const rows = parsePointRankTable($);
        return rows === null
          ? { kind: "none" }
          : { kind: "table", rows, asOf: parsePointRankAsOf($), tables: parseTablesByLabel($) };
      }
    } catch (err) {
      lastError = err.message;
    }
    if (attempt < attempts)
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
  }
  return { kind: "error", message: lastError };
}

/**
 * 1ページに得点率の表が2枚以上ある節（グランプリ＝トライアル２nd・１st・シリーズ戦、チャレンジカップ＝男女の2表）の、表ごとの行。
 * racer_series_points_by_table（マイグレーション225）へ書く。見出しは表の上の div.title9 の span.title9_mainLabel、順はページの上から。
 * 1枚の節は null（新しい表には書かない。racer_series_points が正本）。行は1枚ずつ parsePointRankTable で読む（行の形は同じ）
 * @returns {{tableLabel: string, tableOrder: number, rows: object[]}[]|null}
 */
function parseTablesByLabel($) {
  const tables = $("table").filter((_, t) => $(t).find("th").text().includes("得点率")).toArray();
  if (tables.length < 2) return null;
  return tables.map((t, i) => ({
    tableLabel:
      $(t).closest("div.table1").prevAll("div.title9").first().find("span.title9_mainLabel").text().trim() ||
      `表${i + 1}`,
    tableOrder: i + 1,
    rows: parsePointRankTable(cheerio.load($.html(t))) ?? [],
  }));
}

export { fetchPointRank, parseTablesByLabel };
