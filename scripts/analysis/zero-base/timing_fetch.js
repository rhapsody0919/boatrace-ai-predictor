// 族3「時間の構造」の材料: race_odds の全窓（-60〜0）の単勝・2連単・3連単と、race_odds_final を本番から読み取りだけで取る。
// 本番は ro-query.js（claude_ro・1文・READ ONLY・5000行）だけ。行は OUT_DIR に置き repo に入れない。
//   node --env-file=<.env.local> scripts/analysis/zero-base/timing_fetch.js windows|final
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

const OUT_DIR = process.env.OUT_DIR ?? `${homedir()}/.config/ryujin/private/ai-prediction/zero-base/timing`;
const FROM = process.env.FROM ?? "2026-09-21";
const TO = process.env.TO ?? "2026-12-05";

// 並行の族と接続の枠を分け合うので、「too many connections」は待って最大12回まで取り直す（同じ読み取りの再実行）
function query(text) {
  let out;
  for (let i = 0; ; i++) {
    try {
      out = execFileSync("node", ["scripts/db/ro-query.js", "--json", "--limit", "5000", text], { encoding: "utf8", maxBuffer: 1 << 29, stdio: ["ignore", "pipe", "pipe"] });
      break;
    } catch (e) {
      if (i >= 12 || !String(e.stderr).includes("too many connections")) throw e;
      execFileSync("sleep", [String(5 + 5 * i)]);
    }
  }
  const rows = JSON.parse(out).rows;
  if (rows.length >= 5000) throw new Error(`5000行で切れた。区切りを短くする: ${text.slice(0, 120)}`);
  return rows;
}

function chunks(from, to, days) {
  const out = [];
  const end = Date.parse(`${to}T00:00:00Z`);
  for (let d = Date.parse(`${from}T00:00:00Z`); d <= end; d += days * 86400e3) {
    const b = Math.min(d + (days - 1) * 86400e3, end);
    out.push([new Date(d).toISOString().slice(0, 10), new Date(b).toISOString().slice(0, 10)]);
  }
  return out;
}

// race_id は YYYY-MM-DD-vv-rr。日付の区間は文字の範囲で切る
const win = (a, b, w) => `SELECT race_id, window_min AS w, captured_at, odds_win_1 AS w1, odds_win_2 AS w2, odds_win_3 AS w3, odds_win_4 AS w4, odds_win_5 AS w5, odds_win_6 AS w6,
  exacta_all AS ex, trifecta_all AS tf FROM race_odds WHERE window_min IN (${w}) AND race_id >= '${a}' AND race_id < '${b}~'`;
const fin = (a, b) => `SELECT race_id, win_all AS win, exacta_all AS ex, trifecta_all AS tf FROM race_odds_final WHERE race_id >= '${a}' AND race_id < '${b}~'`;

const what = process.argv[2];
mkdirSync(OUT_DIR, { recursive: true });
if (what === "windows") {
  // 6窓を1文で（3日×約150R×6窓≒2700行 < 5000）。接続の枠が少ないので文の数を減らす
  const rows = chunks(FROM, TO, 3).flatMap(([a, b]) => query(win(a, b, "-60, -30, -15, -10, -5, 0")));
  writeFileSync(`${OUT_DIR}/windows.json`, JSON.stringify(rows));
  console.log(`windows: ${rows.length} 行`);
} else if (what === "final") {
  const rows = chunks(FROM, TO, 4).flatMap(([a, b]) => query(fin(a, b)));
  writeFileSync(`${OUT_DIR}/final.json`, JSON.stringify(rows));
  console.log(`final: ${rows.length} 行`);
} else throw new Error("windows か final を指定する");
