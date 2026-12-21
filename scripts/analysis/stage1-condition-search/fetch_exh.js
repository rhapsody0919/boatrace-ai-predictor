// 展示の後のモデルの材料: レースごとの6艇の展示タイムと、気象（風速・波高・風の区分）を本番から claude_ro（ro-query.js）で読む。
// kb の期は kb_archive_boats.exhibition_time と race_facts（K ファイルの気象）、本体の期は exhibition_data と race_facts（直前情報か結果の気象）。
// 事前登録は非公開の ~/.config/ryujin/private/ai-prediction/2026-12-08/exh-weather-prereg.md。
//   node --env-file=<.env.local の場所> scripts/analysis/stage1-condition-search/fetch_exh.js
// 行は repo に入れず OUT_DIR（既定 ~/.config/ryujin/private/ai-prediction/stage1）の exh.json に置く
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { chunks } from "./fetch.js";

const OUT_DIR = process.env.OUT_DIR ?? `${homedir()}/.config/ryujin/private/ai-prediction/stage1`;
const FROM = process.env.FROM ?? "2019-04-01";
const TO = process.env.TO ?? "2026-12-05";

function query(text) {
  const out = execFileSync("node", ["scripts/db/ro-query.js", "--json", "--limit", "5000", text], { encoding: "utf8", maxBuffer: 1 << 28 });
  const rows = JSON.parse(out).rows;
  if (rows.length >= 5000) throw new Error(`5000行で切れた。区切りを短くする: ${text.slice(0, 120)}`);
  return rows;
}

const kbSql = (a, b) => `SELECT f.race_id, f.wind_speed AS ws, f.wave_height AS wh, f.wind_sector AS wsec, f.condition_source AS csrc,
  array_agg(k.exhibition_time ORDER BY k.boat_number) AS ex
FROM race_facts f JOIN kb_archive_boats k USING (race_id)
WHERE f.era = 'kb' AND f.race_date BETWEEN DATE '${a}' AND DATE '${b}' AND f.has_result GROUP BY f.race_id`;

const mainSql = (a, b) => `SELECT f.race_id, f.wind_speed AS ws, f.wave_height AS wh, f.wind_sector AS wsec, f.condition_source AS csrc,
  (SELECT array_agg(x.exhibition_time ORDER BY b.n) FROM generate_series(1, 6) AS b(n)
     LEFT JOIN exhibition_data x ON x.race_id = f.race_id AND x.boat_number = b.n) AS ex
FROM race_facts f WHERE f.era = 'main' AND f.race_date BETWEEN DATE '${a}' AND DATE '${b}' AND f.has_result`;

const rows = [];
for (const [a, b] of chunks(FROM, TO, 25)) {
  const sql = a <= "2025-12-02" ? kbSql(a, b < "2025-12-02" ? b : "2025-12-02") : null;
  if (sql) rows.push(...query(sql));
  if (b >= "2025-12-03") rows.push(...query(mainSql(a > "2025-12-03" ? a : "2025-12-03", b)));
  process.stderr.write(`${a}〜${b} 累計 ${rows.length}\n`);
}
writeFileSync(`${OUT_DIR}/exh.json`, JSON.stringify(rows));
console.log(`exh.json: ${rows.length}R`);
