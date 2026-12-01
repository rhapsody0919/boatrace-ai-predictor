/**
 * collect-ga4-daily.js - GA4 の日別（チャネル別の PV・sessions・ユーザー、ページの型ごとの PV、google の自然検索の着地）を
 * growth_ga4_daily へ upsert する（PV の日次の取り込み。設計 docs/design/ga4-daily/db-draft.md）。
 *
 * 引数なし: GA4 の 7daysAgo〜yesterday（プロパティの時間帯）を取り直す。定時が抜けても次の回で埋まる。
 * --from/--to: 過去分の取り直し（同じ書き方なので何度回しても二重にならない）。--dry-run は取るだけで DB に繋がない。
 * 変わらない行は書かない。公開のリポジトリの Actions で動くので、ログは日付と行数だけ（数字の値は出さない）。
 *
 * 使い方: node scripts/growth/collect-ga4-daily.js [--from YYYY-MM-DD --to YYYY-MM-DD] [--dry-run]
 * 環境変数: GA4_PROPERTY_ID・GOOGLE_SERVICE_ACCOUNT_KEY_PATH・（--dry-run 以外）SUPABASE_URL・SUPABASE_SERVICE_KEY、
 *   任意で GA4_HOST（既定 www.boat-ai.jp。ga4_daily.json と同じ hostName の絞り）
 * 終了コード: 0 済み、1 設定の誤り・取得・書き込みの失敗・取った範囲が0行
 */
import { createClient } from "@supabase/supabase-js";
import { google } from "googleapis";
import { getGoogleAuthClient } from "../lib/googleServiceAuth.js";
import { DAILY_WINDOW, datesOf, dbDeps, fetchRange, writeRange } from "../lib/growth/ga4DailyStore.js";
import { safeError } from "../lib/growth/gscDaily.js";

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? "");

/** 引数を読む。--from と --to は両方か、どちらも無し */
export function parseArgs(argv) {
  const val = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const from = val("--from");
  const to = val("--to");
  const dryRun = argv.includes("--dry-run");
  if (from === undefined && to === undefined) return { ...DAILY_WINDOW, dryRun };
  if (!isDate(from) || !isDate(to) || from > to) {
    throw new Error("--from と --to は YYYY-MM-DD で両方、from ≦ to");
  }
  return { from, to, dryRun };
}

function requireEnv(names) {
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length > 0) throw new Error(`環境変数が無い: ${missing.join("・")}（Environment prod-jobs の secret）`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  requireEnv(["GA4_PROPERTY_ID", ...(opts.dryRun ? [] : ["SUPABASE_URL", "SUPABASE_SERVICE_KEY"])]);
  const analyticsData = google.analyticsdata({
    version: "v1beta",
    auth: getGoogleAuthClient(["https://www.googleapis.com/auth/analytics.readonly"]),
  });
  const fetchedAt = new Date().toISOString();
  const host = process.env.GA4_HOST || "www.boat-ai.jp";
  const { rows, negativeOther } = await fetchRange(
    analyticsData, process.env.GA4_PROPERTY_ID, host, opts.from, opts.to, fetchedAt,
  ).catch((err) => {
    throw new Error(`GA4 の取得の失敗: ${safeError(err)}`);
  });
  const dates = datesOf(rows);
  console.log(`${opts.from}〜${opts.to}: ${dates.length}日・${rows.length}行${negativeOther > 0 ? `・その他が負で除いた組${negativeOther}` : ""}`);
  if (rows.length === 0) {
    throw new Error("取った範囲の全日で0行だった。サービスアカウントが GA4 のプロパティの閲覧者か・GA4_PROPERTY_ID・GA4_HOST を確かめる");
  }
  if (opts.dryRun) return;
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
  await writeRange(dbDeps(db), dates, rows, (line) => console.log(line));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(`collect-ga4-daily: ${err.message}`);
    process.exit(1);
  });
}
