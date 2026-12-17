// 割れの検証（事前登録 private の 2026-12-09/split-and-marks-prereg.md 問いA）の材料: Watson・Mycroft・Poirot(lgbm-v2) の1着の見込みと、締切・展示の有無を、日ごとに本番から claude_ro で読む（読み取りのみ）。
// 締切の前に作られた行かの判定は split_eval.py が行う（ここでは全行を、締切つきで取る）。行は repo に入れず OUT_DIR の split-raw.json に置く。
//   node --env-file=<.env.local の場所> scripts/analysis/stage1-condition-search/split_fetch.js
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

const OUT_DIR = process.env.OUT_DIR ?? `${homedir()}/.config/ryujin/private/ai-prediction/stage1/split`;
const FROM = process.env.FROM ?? "2026-07-12";
const TO = process.env.TO ?? "2026-12-07";

function query(text) {
  const out = execFileSync("node", ["scripts/db/ro-query.js", "--json", "--limit", "5000", text], { encoding: "utf8", maxBuffer: 1 << 28 });
  const rows = JSON.parse(out).rows;
  if (rows.length >= 5000) throw new Error(`5000行で切れた。区切りを短くする: ${text.slice(0, 120)}`);
  return rows;
}

const daySql = (d) => `SELECT f.race_id, f.venue_code AS v, f.race_number AS rn,
  to_char((f.race_date + f.deadline_time) AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS dl,
  w.win_probs AS ww, w.model_trained_at AS wt, w.predicted_at AS wp,
  m.win_probs AS mw, m.model_trained_at AS mt, m.predicted_at AS mp,
  p.win_probs AS pw, p.predicted_at AS pp,
  (SELECT count(*) FROM exhibition_data x WHERE x.race_id = f.race_id AND x.exhibition_time IS NOT NULL) AS nex,
  (SELECT min(x.created_at) FROM exhibition_data x WHERE x.race_id = f.race_id) AS exc
FROM race_facts f
LEFT JOIN watson_predictions w ON w.race_id = f.race_id
LEFT JOIN mycroft_predictions m ON m.race_id = f.race_id
LEFT JOIN poirot_predictions p ON p.race_id = f.race_id AND p.model_version = 'lgbm-v2'
WHERE f.race_date = DATE '${d}' AND (w.race_id IS NOT NULL OR m.race_id IS NOT NULL OR p.race_id IS NOT NULL)`;

const rows = [];
for (let t = Date.parse(`${FROM}T00:00:00Z`); t <= Date.parse(`${TO}T00:00:00Z`); t += 86400000) {
  const d = new Date(t).toISOString().slice(0, 10);
  rows.push(...query(daySql(d)));
}
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(`${OUT_DIR}/split-raw.json`, JSON.stringify(rows));
console.log(`split-raw.json: ${rows.length}R`);
