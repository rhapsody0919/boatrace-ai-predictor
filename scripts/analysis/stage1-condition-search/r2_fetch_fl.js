// 2回目の列の材料: F・L の走（選手・日・会場・F か L か）を claude_ro（ro-query.js）で読む。今期の F 数・F2 持ち・F の休みの明けを作る。
// 事前登録は非公開の ~/.config/ryujin/private/ai-prediction/2026-12-09/round2-prereg.md。
//   node --env-file=<.env.local の場所> scripts/analysis/stage1-condition-search/r2_fetch_fl.js
// 行は repo に入れず OUT_DIR（既定 ~/.config/ryujin/private/ai-prediction/stage1）の r2-fl.json に置く
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";

const OUT_DIR = process.env.OUT_DIR ?? `${homedir()}/.config/ryujin/private/ai-prediction/stage1`;

function query(text) {
  const out = execFileSync("node", ["scripts/db/ro-query.js", "--json", "--limit", "5000", text], { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] });
  const rows = JSON.parse(out).rows;
  if (rows.length >= 5000) throw new Error(`5000行で切れた: ${text.slice(0, 100)}`);
  return rows;
}

const rows = [];
for (let y = 2019; y <= 2026; y++) {
  for (const [a, b] of [[`${y}-01-01`, `${y}-06-30`], [`${y}-07-01`, `${y}-12-31`]]) {
    rows.push(...query(`SELECT r.racer_id AS r, r.race_date AS d, r.race_id AS id, coalesce(r.is_flying, false) AS f, coalesce(r.is_late_start, false) AS l
FROM run_facts r WHERE r.race_date BETWEEN DATE '${a}' AND DATE '${b}' AND r.racer_id IS NOT NULL AND (r.is_flying OR r.is_late_start)`));
    process.stderr.write(`${a}〜${b} ${rows.length}\n`);
  }
}
writeFileSync(`${OUT_DIR}/r2-fl.json`, JSON.stringify(rows));
console.log(`r2-fl.json: ${rows.length}行`);
