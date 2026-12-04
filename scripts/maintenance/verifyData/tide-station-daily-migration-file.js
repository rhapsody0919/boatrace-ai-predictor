/**
 * マイグレーション 224（潮位の表 tide_station_daily）の verify（verify-tide-station-daily-migration.js）の部品。verify ではない。
 * ファイルの本文を読むだけ（racer-sex-migration-file.js と同じ形）。
 */
import { readFileSync } from "node:fs";

/** マイグレーション 224 の本文 */
export const TIDE_STATION_DAILY_MIGRATION_SQL = readFileSync(
  new URL("../../../docs/db-migration/224_tide_station_daily.sql", import.meta.url),
  "utf8",
);
