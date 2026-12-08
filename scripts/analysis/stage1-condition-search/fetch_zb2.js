// ゼロからの研究の2回目の材料を本番から読む（claude_ro の ro-query.js だけ）。行は repo に入れず OUT_DIR に置く。
//   node --env-file=<.env.local> scripts/analysis/stage1-condition-search/fetch_zb2.js odds|exh
// odds: 2026-09-21〜12-06 の全窓×全券種のオッズ・確定のオッズ・払戻。exh: 2025-12-03〜2026-12-06 の展示と結果
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { chunks } from "./fetch.js";

const OUT_DIR = process.env.OUT_DIR ?? `${homedir()}/.config/ryujin/private/ai-prediction/zero-base2`;

function query(text) {
  const out = execFileSync("node", ["scripts/db/ro-query.js", "--json", "--limit", "5000", text], { encoding: "utf8", maxBuffer: 1 << 29 });
  const rows = JSON.parse(out).rows;
  if (rows.length >= 5000) throw new Error(`5000行で切れた: ${text.slice(0, 100)}`);
  return rows;
}

const oddsSql = (a, b) => `SELECT race_id, window_min AS w, odds_win_1 w1, odds_win_2 w2, odds_win_3 w3, odds_win_4 w4, odds_win_5 w5, odds_win_6 w6,
  odds_place_1_low p1, odds_place_2_low p2, odds_place_3_low p3, odds_place_4_low p4, odds_place_5_low p5, odds_place_6_low p6,
  exacta_all ex, quinella_all qu, wide_all wd, trio_all tr, trifecta_all tf
FROM race_odds WHERE window_min IS NOT NULL AND race_id >= '${a}' AND race_id < '${b}~'`;

const resSql = (a, b) => `SELECT r.race_id, r.rank1, r.rank2, r.rank3, r.payout_win pw, r.payout_place_1 pp1, r.payout_place_2 pp2,
  r.payout_exacta pex, r.payout_quinella pqu, r.payout_wide_1 pw1, r.payout_wide_2 pw2, r.payout_wide_3 pw3,
  r.payout_trifecta ptf, r.payout_trio ptr, r.refund_boats rf, r.race_status st,
  (SELECT json_agg(json_build_object('t', p.bet_type, 'c', p.combination, 'y', p.payout)) FROM race_payouts p WHERE p.race_id = r.race_id) AS pays
FROM race_results r WHERE r.race_id >= '${a}' AND r.race_id < '${b}~'`;

const exhSql = (a, b) => `SELECT f.race_id, f.race_date::text AS d, f.venue_code v, f.fo, f.payout_win pw, f.combo_3tan c3, f.payout_3tan p3, f.refund_boats rf,
  array_agg(e.start_timing ORDER BY e.boat_number) ex_st, array_agg(e.start_flag ORDER BY e.boat_number) ex_fl,
  array_agg(e.exhibition_time ORDER BY e.boat_number) ex_t, array_agg(e.is_absent ORDER BY e.boat_number) ab,
  array_agg(e.boat_number ORDER BY e.boat_number) bn
FROM (SELECT race_id, race_date, venue_code, finish_order fo, payout_win, combo_3tan, payout_3tan, refund_boats FROM race_facts
      WHERE era = 'main' AND has_result AND race_date BETWEEN DATE '${a}' AND DATE '${b}') f
JOIN exhibition_data e USING (race_id) GROUP BY 1, 2, 3, 4, 5, 6, 7, 8`;

function run(name, sql, from, to, days) {
  const rows = chunks(from, to, days).flatMap(([a, b]) => {
    const r = query(sql(a, b));
    console.error(`${name} ${a}〜${b} ${r.length}`);
    return r;
  });
  writeFileSync(`${OUT_DIR}/${name}.json`, JSON.stringify(rows));
  console.log(`${name}: ${rows.length} 行`);
}

function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const what = process.argv[2];
  if (what === "odds") {
    run("odds", oddsSql, "2026-09-21", "2026-12-06", 1);
    run("results", resSql, "2026-09-21", "2026-12-06", 3);
  } else if (what === "exh") {
    run("exh", exhSql, "2025-12-03", "2026-12-06", 5);
  } else throw new Error("odds か exh を指定する");
}

main();
