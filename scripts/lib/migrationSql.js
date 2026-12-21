/**
 * docs/db-migration/ の番号 n のマイグレーションの SQL を読む（PGlite の試験で当てるため）。
 * 番号に合うファイルがちょうど1本でなければ throw（枝番や重複を黙って選ばない）
 */
import { readFileSync, readdirSync } from "node:fs";

const DIR = new URL("../../docs/db-migration/", import.meta.url);

export function migrationSql(n) {
  const hits = readdirSync(DIR).filter((f) => new RegExp(`^${n}_.+\\.sql$`).test(f));
  if (hits.length !== 1) throw new Error(`マイグレーション ${n} のファイルが ${hits.length} 本（1本のはず）: ${hits.join(", ")}`);
  return readFileSync(new URL(hits[0], DIR), "utf8");
}
