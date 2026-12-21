/**
 * マイグレーション 228（GA4 のイベントの日別 growth_ga4_events_daily）の verify の部品。verify ではない。
 * ファイルの本文を読むだけ（series-points-by-table-migration-file.js と同じ形）。
 */
import { readFileSync } from "node:fs";

/** マイグレーション 228 の本文 */
export const GA4_EVENTS_DAILY_MIGRATION_SQL = readFileSync(
  new URL("../../../docs/db-migration/228_growth_ga4_events_daily.sql", import.meta.url),
  "utf8",
);
