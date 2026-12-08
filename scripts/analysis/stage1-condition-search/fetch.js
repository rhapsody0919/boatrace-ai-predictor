// 条件探し（段1）の材料を本番から読む: kb の期のレースの行（6艇の発走前の値・結果・払戻）と、選手の月ごとの進入と着順点。
// 手順は非公開の手順書 ~/.config/ryujin/private/ai-prediction/2026-12-06/stage1-protocol.md、本番の使い道は docs/design/outer-boats-alert/plan.md。本番は claude_ro の ro-query.js だけで読む（1回1文・30秒・5000行）。
//   node --env-file=<.env.local の場所> scripts/analysis/stage1-condition-search/fetch.js races|monthly
// 行は repo に入れず OUT_DIR（既定 ~/.config/ryujin/private/ai-prediction/stage1）に置く
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

const OUT_DIR = process.env.OUT_DIR ?? `${homedir()}/.config/ryujin/private/ai-prediction/stage1`;
const FROM = process.env.FROM ?? "2019-04-01";
const TO = process.env.TO ?? "2025-12-02"; // 既定は kb の最後。本体の期は FROM・TO を与えて main・odds で読む

function query(text) {
  const out = execFileSync("node", ["scripts/db/ro-query.js", "--json", "--limit", "5000", text], { encoding: "utf8", maxBuffer: 1 << 28 });
  const rows = JSON.parse(out).rows;
  if (rows.length >= 5000) throw new Error(`5000行で切れた。区切りを短くする: ${text.slice(0, 120)}`);
  return rows;
}

/** [a, b] の日付の区切り（両端を含む） */
export function chunks(from, to, days) {
  const out = [];
  const end = Date.parse(`${to}T00:00:00Z`);
  for (let d = Date.parse(`${from}T00:00:00Z`); d <= end; d += days * 86400e3) {
    const b = Math.min(d + (days - 1) * 86400e3, end);
    out.push([new Date(d).toISOString().slice(0, 10), new Date(b).toISOString().slice(0, 10)]);
  }
  return out;
}

/** レース1行に6艇を配列で（艇番の順）。級・勝率は kb の B ファイル（発走前）、着・返還は facts */
const racesSql = (a, b) => `SELECT f.race_id, f.race_date::text AS d, f.venue_code AS v, f.race_number AS rn, f.race_grade AS g,
  f.series_day AS sd, f.is_final_day AS fd, f.stage_raw AS st, f.field_gender AS fg, f.dead_heat AS dh,
  f.finish_order AS fo, f.payout_win AS pw, f.combo_3tan AS c3, f.payout_3tan AS p3, f.payout_3fuku AS p3f, f.refund_boats AS rf,
  array_agg(k.racer_id ORDER BY k.boat_number) AS rid, array_agg(k.class ORDER BY k.boat_number) AS cls,
  array_agg(k.national_win_rate ORDER BY k.boat_number) AS nwr, array_agg(k.local_win_rate ORDER BY k.boat_number) AS lwr,
  array_agg(k.motor_2rate ORDER BY k.boat_number) AS m2, array_agg(k.age ORDER BY k.boat_number) AS age,
  array_agg(k.boat_number ORDER BY k.boat_number) AS bn
FROM race_facts f JOIN kb_archive_boats k USING (race_id)
WHERE f.era = 'kb' AND f.race_date BETWEEN DATE '${a}' AND DATE '${b}' AND f.has_result
GROUP BY f.race_id`;

/** 選手×月: 4〜6号艇で出た走と、そのうち1〜3コースに入った走、着順点（1着10…6着1、着の無い走は除く）の和と走数 */
const monthlySql = (a, b) => `SELECT racer_id AS r, to_char(race_date, 'YYYY-MM') AS m,
  count(*) FILTER (WHERE boat_number >= 4 AND course IS NOT NULL) AS out_n,
  count(*) FILTER (WHERE boat_number >= 4 AND course BETWEEN 1 AND 3) AS out_in,
  count(finish_rank) AS fin_n,
  sum(CASE finish_rank WHEN 1 THEN 10 WHEN 2 THEN 8 WHEN 3 THEN 6 WHEN 4 THEN 4 WHEN 5 THEN 2 WHEN 6 THEN 1 END) AS pts
FROM run_facts WHERE race_date BETWEEN DATE '${a}' AND DATE '${b}' AND racer_id IS NOT NULL GROUP BY 1, 2`;

/** 本体の期: 級・勝率は出走表（race_entries）。列の名前は kb と同じにそろえる */
const mainSql = (a, b) => `SELECT f.race_id, f.race_date::text AS d, f.venue_code AS v, f.race_number AS rn, f.race_grade AS g,
  f.series_day AS sd, f.is_final_day AS fd, f.stage_raw AS st, f.field_gender AS fg, f.dead_heat AS dh,
  f.finish_order AS fo, f.payout_win AS pw, f.combo_3tan AS c3, f.payout_3tan AS p3, f.payout_3fuku AS p3f, f.refund_boats AS rf,
  array_agg(e.racer_id ORDER BY e.boat_number) AS rid, array_agg(e.grade ORDER BY e.boat_number) AS cls,
  array_agg(e.win_rate ORDER BY e.boat_number) AS nwr, array_agg(e.local_win_rate ORDER BY e.boat_number) AS lwr,
  array_agg(e.motor_2rate ORDER BY e.boat_number) AS m2, array_agg(e.age ORDER BY e.boat_number) AS age,
  array_agg(e.boat_number ORDER BY e.boat_number) AS bn
FROM race_facts f JOIN race_entries e USING (race_id)
WHERE f.era = 'main' AND f.race_date BETWEEN DATE '${a}' AND DATE '${b}' AND f.has_result
GROUP BY f.race_id`;

/** 締切5分前の3連単・3連複の全部の組のオッズと、締切時のオッズ */
const oddsSql = (a, b) => `SELECT o.race_id, o.trifecta_all AS t5, o.trio_all AS r5, x.trifecta_all AS tf, x.trio_all AS rf
FROM race_odds o LEFT JOIN race_odds_final x USING (race_id)
WHERE o.window_min = -5 AND o.race_id >= '${a}' AND o.race_id < '${b}~'`;

function main() {
  const what = process.argv[2];
  mkdirSync(OUT_DIR, { recursive: true });
  const table = { races: [racesSql, 25], monthly: [monthlySql, 62], main: [mainSql, 25], odds: [oddsSql, 4] };
  const [sql, days] = table[what] ?? [null, 0];
  if (!sql) throw new Error("races・monthly・main・odds のどれかを指定する");
  const rows = chunks(FROM, TO, days).flatMap(([a, b]) => {
    const r = query(sql(a, b));
    console.error(`${a}〜${b} ${r.length}`);
    return r;
  });
  const name = process.env.TO ? `${what}-${FROM}-${TO}` : what;
  writeFileSync(`${OUT_DIR}/${name}.json`, JSON.stringify(rows));
  console.log(`${name}: ${rows.length} 行 → ${OUT_DIR}/${name}.json`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
