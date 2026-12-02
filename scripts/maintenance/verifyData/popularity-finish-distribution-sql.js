/**
 * マイグレーション 220（全国の人気×枠番ごとの着順の数、popularity_finish_distribution）の verify
 * （verify-popularity-finish-distribution.js）の部品。verify ではない。SQL の本文を読むだけ（racer-boat-return-baseline-sql.js と同じ形）。
 */
import { readFile } from "node:fs/promises";

export const MIGRATION_220_SQL = await readFile(
  new URL(
    "../../../docs/db-migration/220_popularity_finish_distribution.sql",
    import.meta.url,
  ),
  "utf8",
);
