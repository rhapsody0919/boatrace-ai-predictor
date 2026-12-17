// 直前の更新の研究（2026-12-11）の材料: レースごとの締切の時刻と気象（風速・波高・風の区分・出所）を race_facts から claude_ro で読む。
// 前のレースの時点の気象（展示の前・展示の時に手に入る値）は、同じ場・日の前のレースの行から Python 側で組む。
// 事前登録は非公開の ~/.config/ryujin/private/ai-prediction/2026-12-11/late-update-prereg.md。
//   node --env-file=<.env.local の場所> scripts/analysis/stage1-condition-search/fetch_wx_lag.js
// 行は repo に入れず OUT_DIR（既定 ~/.config/ryujin/private/ai-prediction/stage1）の wx-lag.json に置く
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

const sql = (a, b) => `SELECT race_id AS id, era, deadline_time AS dl, wind_speed AS ws, wave_height AS wh, wind_sector AS wsec, condition_source AS csrc
FROM race_facts WHERE race_date BETWEEN DATE '${a}' AND DATE '${b}'`;

// MODE=orig: オリジナル展示（一周・まわり足・直線、2026-09-22〜）の値を orig-ex.json へ（段 (d)、記述）
const origSql = (a, b) => `SELECT v.race_id AS id, v.boat_number AS b, v.kind AS k, v.value AS x
FROM race_original_exhibition_values v WHERE v.race_id >= '${a}' AND v.race_id < '${b}-99' AND v.kind IN ('一周', 'まわり足', '直線')`;

// MODE=slots: 結果の取得の枠（job=result）の済んだ時刻を result-slots.json へ（段 (c')、本番で間に合うかの判定）
const slotSql = (a, b) => `SELECT race_id AS id, status AS st, outcome AS oc, done_at AS t
FROM scrape_slots WHERE job = 'result' AND race_date BETWEEN DATE '${a}' AND DATE '${b}'`;

const orig = process.env.MODE === "orig";
const slots = process.env.MODE === "slots";
const rows = [];
for (const [a, b] of chunks(orig ? "2026-09-22" : slots ? "2026-10-01" : FROM, TO, orig ? 1 : 20)) {
  rows.push(...query(orig ? origSql(a, b) : slots ? slotSql(a, b) : sql(a, b)));
  process.stderr.write(`${a}〜${b} 累計 ${rows.length}\n`);
}
const file = orig ? "orig-ex.json" : slots ? "result-slots.json" : "wx-lag.json";
writeFileSync(`${OUT_DIR}/${file}`, JSON.stringify(rows));
console.log(`${file}: ${rows.length} 行`);
