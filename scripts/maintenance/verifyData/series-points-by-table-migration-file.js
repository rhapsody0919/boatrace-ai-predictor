/**
 * マイグレーション 225（得点率一覧の表ごとの成績 racer_series_points_by_table）の verify の部品。verify ではない。
 * ファイルの本文を読むだけ（tide-station-daily-migration-file.js と同じ形）。
 */
import { readFileSync } from "node:fs";

/** マイグレーション 225 の本文 */
export const SERIES_POINTS_BY_TABLE_MIGRATION_SQL = readFileSync(
  new URL("../../../docs/db-migration/225_racer_series_points_by_table.sql", import.meta.url),
  "utf8",
);
