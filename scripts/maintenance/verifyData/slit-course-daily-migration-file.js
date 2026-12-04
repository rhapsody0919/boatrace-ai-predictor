/**
 * マイグレーション 226（スリット隊形×コースの日ごとの前集計と RPC）の verify の部品。verify ではない。
 * ファイルの本文を読むだけ（series-points-by-table-migration-file.js と同じ形）。
 */
import { readFileSync } from "node:fs";

/** マイグレーション 226 の本文 */
export const SLIT_COURSE_DAILY_MIGRATION_SQL = readFileSync(
  new URL("../../../docs/db-migration/226_slit_course_daily.sql", import.meta.url),
  "utf8",
);
