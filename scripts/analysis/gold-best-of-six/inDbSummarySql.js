// 金の枠の集計の SQL（同じ所の in-db-summary.sql）を読む口。窓口は .sql をそのまま流し、
// 試験（scripts/maintenance/verify-gold-best-of-six-in-db-sql.js）はここから読む（guard-weakening が製品のファイルとして辿れるように）
import fs from "node:fs";

export function readInDbSummarySql() {
  return fs.readFileSync(new URL("./in-db-summary.sql", import.meta.url), "utf8");
}
