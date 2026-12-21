// 族1（情報の優位）の材料: オッズの期の直前情報（展示タイム・展示ST・tilt・展示進入・気象）と、窓ごとの単勝オッズ・窓 -30/-15 の3連単。
// 本番は ro-query.js（読み取り専用）だけ。1文・5000行まで。日付で区切る。
//   node --env-file=$HOME/.config/ryujin/private/ro-db.env scripts/analysis/zero-base/info/fetch_info.js
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { chunks } from "../../stage1-condition-search/fetch.js";

const OUT = `${homedir()}/.config/ryujin/private/ai-prediction/zero-base/info`;
const FROM = "2026-09-21", TO = "2026-12-05";

const sleep = (s) => execFileSync("sleep", [String(s)]);
function query(text) {
  // 他のセッションと接続数の枠を分け合う（claude_ro）。「too many connections」は待って取り直す（最大12回）
  let out;
  for (let i = 0; ; i++) {
    try {
      out = execFileSync("node", ["scripts/db/ro-query.js", "--json", "--limit", "5000", text], { encoding: "utf8", maxBuffer: 1 << 29, stdio: ["ignore", "pipe", "pipe"] });
      break;
    } catch (e) {
      if (i >= 12 || !/too many connections/.test(String(e.stderr))) throw e;
      sleep(20);
    }
  }
  const rows = JSON.parse(out).rows;
  if (rows.length >= 5000) throw new Error(`5000行で切れた: ${text.slice(0, 100)}`);
  return rows;
}
const rng = (a, b) => `race_id >= '${a}' AND race_id < '${b}~'`;
const sqls = {
  exh: (a, b) => `SELECT race_id, array_agg(boat_number ORDER BY boat_number) AS bn, array_agg(exhibition_time ORDER BY boat_number) AS et,
    array_agg(start_timing ORDER BY boat_number) AS est, array_agg(tilt ORDER BY boat_number) AS tilt,
    array_agg(exhibition_course ORDER BY boat_number) AS ec, json_agg(parts_changed ORDER BY boat_number) AS pc,
    json_agg(propeller_change ORDER BY boat_number) AS pr
    FROM exhibition_data WHERE ${rng(a, b)} GROUP BY race_id`,
  cond: (a, b) => `SELECT race_id, weather, wind_speed, wave_height, wind_direction, temperature, water_temperature FROM race_conditions WHERE ${rng(a, b)}`,
  win: (a, b) => `SELECT race_id, window_min AS w, odds_win_1 AS o1, odds_win_2 AS o2, odds_win_3 AS o3, odds_win_4 AS o4, odds_win_5 AS o5, odds_win_6 AS o6
    FROM race_odds WHERE ${rng(a, b)} AND window_min IS NOT NULL`,
  tf: (a, b) => `SELECT race_id, window_min AS w, trifecta_all AS t FROM race_odds WHERE ${rng(a, b)} AND window_min IN (-30, -15)`,
  fin: (a, b) => `SELECT race_id, win_all FROM race_odds_final WHERE ${rng(a, b)}`,
};
mkdirSync(OUT, { recursive: true });
const what = process.argv[2];
const days = { exh: 5, cond: 7, win: 2, tf: 2, fin: 7 };
for (const k of what ? [what] : Object.keys(sqls)) {
  const rows = chunks(FROM, TO, days[k]).flatMap(([a, b]) => { const r = query(sqls[k](a, b)); console.error(k, a, b, r.length); return r; });
  writeFileSync(`${OUT}/${k}.json`, JSON.stringify(rows));
  console.log(k, rows.length);
}
