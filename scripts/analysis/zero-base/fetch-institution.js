// 族5「制度の端」の材料を本番から読む（読み取りだけ）。接続の枠が他と取り合いになるので、満杯のときは待って再試行する。
//   node --env-file=<.env.local の場所> scripts/analysis/zero-base/fetch-institution.js kb2|odds|results|special
// 出力は OUT_DIR（既定 ~/.config/ryujin/private/ai-prediction/zero-base/institution）。行は repo に入れない。
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

const OUT_DIR = process.env.OUT_DIR ?? `${homedir()}/.config/ryujin/private/ai-prediction/zero-base/institution`;
const sleep = (s) => execFileSync("sleep", [String(s)]);

function query(text) {
  for (let i = 0; i < 40; i++) {
    try {
      const out = execFileSync("node", ["scripts/db/ro-query.js", "--json", "--limit", "5000", text], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });
      const rows = JSON.parse(out).rows;
      if (rows.length >= 5000) throw new Error(`5000行で切れた。区切りを短くする: ${text.slice(0, 100)}`);
      return rows;
    } catch (e) {
      const msg = `${e.stderr ?? ""}${e.stdout ?? ""}${e.message}`;
      if (/too many connections|timeout|ECONN|terminating/i.test(msg) && i < 39) { sleep(10); continue; }
      throw new Error(`読み取りに失敗: ${msg.slice(0, 300)}`);
    }
  }
}

export function chunks(from, to, days) {
  const out = [];
  const end = Date.parse(`${to}T00:00:00Z`);
  for (let d = Date.parse(`${from}T00:00:00Z`); d <= end; d += days * 86400e3) {
    const b = Math.min(d + (days - 1) * 86400e3, end);
    out.push([new Date(d).toISOString().slice(0, 10), new Date(b).toISOString().slice(0, 10)]);
  }
  return out;
}

const SQL = {
  // kb の2連単・2連複の払戻（探索期）
  kb2: [(a, b) => `SELECT race_id, payout_2tan AS p2t, payout_2fuku AS p2f FROM kb_archive_races WHERE has_result AND race_date BETWEEN DATE '${a}' AND DATE '${b}'`, 25, "2019-04-01", "2023-12-31"],
  // kb の返還艇（kb の race_facts.refund_boats は空。本体で refund_boats と一致を確かめた finish_code F・K0・K1・L0・L1 から作る。S0〜S2 は返還されない）
  refunds: [(a, b) => `SELECT race_id, array_agg(boat_number ORDER BY boat_number) AS rf FROM run_facts WHERE era='kb' AND race_date BETWEEN DATE '${a}' AND DATE '${b}' AND finish_code IN ('F','K0','K1','L0','L1') GROUP BY race_id`, 90, "2019-04-01", "2023-12-31"],
  // 締切時の全組オッズ（記述期）
  odds: [(a, b) => `SELECT race_id, win_all AS w, place_all AS pl, exacta_all AS ex, quinella_all AS q, wide_all AS wd, trifecta_all AS t3, trio_all AS t3f FROM race_odds_final WHERE race_id >= '${a}' AND race_id < '${b}~'`, 2, "2026-09-29", "2026-12-05"],
  // 結果と単勝・複勝の払戻（記述期）
  results: [(a, b) => `SELECT race_id, finish_order AS fo, payout_win AS pw, payout_place_1 AS pp1, payout_place_2 AS pp2, refund_boats AS rf, dead_heat AS dh FROM race_facts WHERE era='main' AND has_result AND race_date BETWEEN DATE '${a}' AND DATE '${b}'`, 25, "2026-09-29", "2026-12-05"],
  // 払戻の状態の券種別の件数（記述期）
  special: [(a, b) => `SELECT bet_type, payout_status, count(*) AS n, min(payout) AS mn, max(payout) AS mx FROM race_payouts WHERE race_id >= '${a}' AND race_id < '${b}~' GROUP BY 1, 2`, 40, "2026-09-29", "2026-12-05"],
};

function main() {
  const what = process.argv[2];
  const [sql, days, from, to] = SQL[what] ?? [];
  if (!sql) throw new Error("kb2・odds・results・special のどれかを指定する");
  mkdirSync(OUT_DIR, { recursive: true });
  const rows = chunks(process.env.FROM ?? from, process.env.TO ?? to, days).flatMap(([a, b]) => {
    const r = query(sql(a, b));
    console.error(`${a}〜${b} ${r.length}`);
    return what === "special" ? r.map((x) => ({ ...x, a, b })) : r;
  });
  writeFileSync(`${OUT_DIR}/${what}.json`, JSON.stringify(rows));
  console.error(`done ${what} ${rows.length}`);
}
main();
