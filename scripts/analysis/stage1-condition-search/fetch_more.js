// 朝のやり直しの材料: レースごとの6艇のボート2連率・全国2連率・当地2連率・体重・支部と、選手×月×コースの走数・1着・3着内、選手×月の F の数を claude_ro（ro-query.js）で読む。
// 事前登録は非公開の ~/.config/ryujin/private/ai-prediction/2026-12-08/morning-plus-prereg.md。
//   node --env-file=<.env.local の場所> scripts/analysis/stage1-condition-search/fetch_more.js
// 行は repo に入れず OUT_DIR（既定 ~/.config/ryujin/private/ai-prediction/stage1）の more.json・course-monthly.json に置く
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { chunks } from "./fetch.js";

const OUT_DIR = process.env.OUT_DIR ?? `${homedir()}/.config/ryujin/private/ai-prediction/stage1`;
const FROM = process.env.FROM ?? "2019-04-01";
const TO = process.env.TO ?? "2026-12-05";

function query(text, tries = 3) {
  let out;
  try {
    out = execFileSync("node", ["scripts/db/ro-query.js", "--json", "--limit", "5000", text], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    // 読み取りの30秒の上限で落ちることがある（初回の読み込みが遅いとき）。3回まで同じ文で取り直す
    if (tries > 1 && /statement timeout/.test(String(e.stderr))) return query(text, tries - 1);
    throw e;
  }
  const rows = JSON.parse(out).rows;
  if (rows.length >= 5000) throw new Error(`5000行で切れた。区切りを短くする: ${text.slice(0, 120)}`);
  return rows;
}

const kbSql = (a, b) => `SELECT f.race_id, array_agg(k.boat_2rate ORDER BY k.boat_number) AS b2, array_agg(k.national_2rate ORDER BY k.boat_number) AS n2,
  array_agg(k.local_2rate ORDER BY k.boat_number) AS l2, array_agg(k.weight ORDER BY k.boat_number) AS w, array_agg(k.branch ORDER BY k.boat_number) AS br
FROM race_facts f JOIN kb_archive_boats k USING (race_id)
WHERE f.era = 'kb' AND f.race_date BETWEEN DATE '${a}' AND DATE '${b}' AND f.has_result GROUP BY f.race_id`;

const mainSql = (a, b) => `SELECT f.race_id, array_agg(e.boat_2rate ORDER BY e.boat_number) AS b2, array_agg(e.global_2rate ORDER BY e.boat_number) AS n2,
  array_agg(e.local_2rate ORDER BY e.boat_number) AS l2, array_agg(e.weight_kg ORDER BY e.boat_number) AS w, array_agg(e.branch ORDER BY e.boat_number) AS br
FROM race_facts f JOIN race_entries e USING (race_id)
WHERE f.era = 'main' AND f.race_date BETWEEN DATE '${a}' AND DATE '${b}' AND f.has_result GROUP BY f.race_id`;

/** 選手×月×コース: 走数（着のある走）・1着・3着内・F の数・ST（F・L を除く）の数と和。月の和はコースを足し上げて作る */
const courseSql = (a, b, c) => `SELECT r.racer_id AS r, to_char(r.race_date, 'YYYY-MM') AS m, r.course AS c,
  count(r.finish_rank) AS n, count(*) FILTER (WHERE r.finish_rank = 1) AS w1, count(*) FILTER (WHERE r.finish_rank <= 3) AS t3,
  count(*) FILTER (WHERE r.is_flying) AS fl,
  count(r.start_timing) FILTER (WHERE NOT coalesce(r.is_flying, false) AND NOT coalesce(r.is_late_start, false)) AS st_n,
  sum(r.start_timing) FILTER (WHERE NOT coalesce(r.is_flying, false) AND NOT coalesce(r.is_late_start, false)) AS st_sum
FROM run_facts r JOIN race_facts f USING (race_id)
WHERE r.race_date BETWEEN DATE '${a}' AND DATE '${b}' AND r.racer_id IS NOT NULL AND f.has_result
  AND ${c === null ? "r.course IS NULL" : `r.course = ${c}`} GROUP BY 1, 2, 3`;

const races = [];
const course = [];
for (const [a, b] of chunks(FROM, TO, 25)) {
  if (a <= "2025-12-02") races.push(...query(kbSql(a, b < "2025-12-02" ? b : "2025-12-02")));
  if (b >= "2025-12-03") races.push(...query(mainSql(a > "2025-12-03" ? a : "2025-12-03", b)));
  process.stderr.write(`${a}〜${b} レース ${races.length}\n`);
}
writeFileSync(`${OUT_DIR}/more.json`, JSON.stringify(races));
// 月×コースで区切る（選手×月×コースの行が7日の区切りでも5000行を超えたため）
const months = [];
for (let d = new Date(`${FROM.slice(0, 7)}-01T00:00:00Z`); d <= new Date(`${TO}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1)) {
  const a = d.toISOString().slice(0, 10);
  const e = new Date(d); e.setUTCMonth(e.getUTCMonth() + 1); e.setUTCDate(0);
  months.push([a < FROM ? FROM : a, e.toISOString().slice(0, 10) > TO ? TO : e.toISOString().slice(0, 10)]);
}
for (const [a, b] of months) {
  for (const c of [1, 2, 3, 4, 5, 6, null]) course.push(...query(courseSql(a, b, c)));
  process.stderr.write(`${a}〜${b} コース ${course.length}\n`);
}
writeFileSync(`${OUT_DIR}/course-monthly.json`, JSON.stringify(course));
console.log(`more.json: ${races.length}R、course-monthly.json: ${course.length}行`);
