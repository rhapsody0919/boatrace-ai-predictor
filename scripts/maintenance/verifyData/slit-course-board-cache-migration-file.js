/**
 * マイグレーション（スリット×コースの表の12通りの答えの表 slit_course_board_cache）の verify の部品。verify ではない。
 * 番号は PR のときに付くので、docs/db-migration の `*_slit_course_board_cache.sql` を1つ探して読む。
 * 環境変数 SLIT_BOARD_CACHE_SQL にファイルの道があればそれを読む（番号の付く前の案を確かめるため）。
 */
import { readFileSync, readdirSync } from "node:fs";

const DIR = new URL("../../../docs/db-migration/", import.meta.url);

function findFile() {
  if (process.env.SLIT_BOARD_CACHE_SQL) return process.env.SLIT_BOARD_CACHE_SQL;
  const hits = readdirSync(DIR).filter((f) => /^\d{3}_slit_course_board_cache\.sql$/.test(f));
  if (hits.length !== 1) throw new Error(`docs/db-migration に *_slit_course_board_cache.sql が1つでない（${hits.length}件）`);
  return new URL(hits[0], DIR);
}

/** マイグレーションの本文 */
export const SLIT_BOARD_CACHE_MIGRATION_SQL = readFileSync(findFile(), "utf8");
