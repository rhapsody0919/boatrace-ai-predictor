// オッズに依らない絞り（女子戦・新人・レース厳選・買い目を絞る）の単勝・3連単の均等買いの回収率を、時期で分けて区間つきで出す。
// 事前の登録（回収率を見る前に固定した基準2本・絞り5本・判定）は docs/design/holmes-filter-roi/README.md。
// 本番は claude_ro の ro-query.js だけで読む（1回1文・30秒）。作り手は回さず、オーナーのセッションか審査役が回す（AGENTS.md 安全の6点の2）。
//   node --env-file=<.env.local の場所> scripts/analysis/holmes-filter-roi/run.js            # 読んで集計し result.json を書く
//   node scripts/analysis/holmes-filter-roi/run.js --summarize                                # result.json の raw から集計だけやり直す
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const OUT = "data/analysis/holmes-filter-roi/result.json";
const STAKE = 100;
const Z_PERIOD = 1.96;
const Z_BONFERRONI_K5 = 2.58; // 絞り5本の多重比較（両側 0.05/5）

// 対象のレースと艇。返還は着のコード F・L・K（kb の期は race_facts.refund_boats が未充填のため run_facts から）
const COMMON = `WITH r AS (
  SELECT race_id, race_date, payout_win, payout_3tan, combo_3tan, field_gender, finish_order[1] AS win,
    CASE WHEN race_date < DATE '2024-01-01' THEN 'p1' WHEN race_date <= DATE '2025-12-02' THEN 'p2' ELSE 'p3' END AS p
  FROM race_facts
  WHERE has_result AND NOT dead_heat AND payout_win IS NOT NULL AND finish_order[1] IS NOT NULL
), b AS (
  SELECT race_id, boat_number, racer_id, racer_class, race_date, coalesce(finish_code ~ '^(F|L|K)', false) AS refunded
  FROM run_facts
)`;
const SINGLE = `sum(CASE WHEN b.refunded THEN ${STAKE} WHEN b.boat_number = r.win THEN r.payout_win ELSE 0 END) AS ret, count(*) AS bets`;
const AGG = `SELECT key, p, count(*) AS races, sum(bets) AS bets, sum(ret) AS ret, sum(ret::numeric * ret) AS ret_sq
FROM per_race GROUP BY key, p ORDER BY key, p`;
// 級の組（1号艇の級と、2〜6号艇の A1 の数）。F3・F4・F5 が使う
const CLS = `cls AS (
  SELECT race_id,
    max(racer_class) FILTER (WHERE boat_number = 1) AS c1,
    count(*) FILTER (WHERE boat_number > 1 AND racer_class = 'A1') AS a1_out,
    array_agg(boat_number) FILTER (WHERE refunded) AS ref
  FROM b GROUP BY race_id
)`;

/** 1本ずつの問い合わせ（同じレースの複数点は per_race でレースにまとめ、分散をレース単位で取る） */
export const QUERIES = Object.freeze({
  b0_lane: `${COMMON}, per_race AS (
  SELECT 'lane' || b.boat_number AS key, r.p, r.race_id, ${SINGLE}
  FROM r JOIN b USING (race_id) GROUP BY 1, 2, 3
) ${AGG}`,
  b1_class: `${COMMON}, per_race AS (
  SELECT 'class_' || b.racer_class AS key, r.p, r.race_id, ${SINGLE}
  FROM r JOIN b USING (race_id) WHERE b.racer_class IS NOT NULL GROUP BY 1, 2, 3
) ${AGG}`,
  f1_female: `${COMMON}, per_race AS (
  SELECT 'f1_female_lane1' AS key, r.p, r.race_id, ${SINGLE}
  FROM r JOIN b USING (race_id) WHERE r.field_gender = 'female' AND b.boat_number = 1 GROUP BY 1, 2, 3
) ${AGG}`,
  f2_rookie: `${COMMON}, first_seen AS (
  SELECT racer_id, min(race_date) AS d0 FROM run_facts WHERE racer_id IS NOT NULL GROUP BY racer_id
), per_race AS (
  SELECT 'f2_rookie' AS key, r.p, r.race_id, ${SINGLE}
  FROM r JOIN b USING (race_id) JOIN first_seen f ON f.racer_id = b.racer_id
  WHERE f.d0 >= DATE '2019-07-01' AND r.race_date >= DATE '2021-07-01' AND r.race_date <= f.d0 + 730
  GROUP BY 1, 2, 3
) ${AGG}`,
  f3_f4_select: `${COMMON}, ${CLS}, per_race AS (
  SELECT CASE WHEN cls.c1 = 'A1' THEN 'f3_solid_lane1' ELSE 'f4_lone_a1' END AS key, r.p, r.race_id, ${SINGLE}
  FROM r JOIN cls USING (race_id) JOIN b USING (race_id)
  WHERE (cls.c1 = 'A1' AND cls.a1_out = 0 AND b.boat_number = 1)
     OR (cls.c1 IN ('B1', 'B2') AND cls.a1_out = 1 AND b.boat_number > 1 AND b.racer_class = 'A1')
  GROUP BY 1, 2, 3
) ${AGG}`,
  // 組の中に返還艇がいればその組は返還（3連単の決まり）
  f5_trifecta: `${COMMON}, ${CLS}, combos AS (
  SELECT c, string_to_array(c, '-')::smallint[] AS boats FROM unnest(ARRAY['1-2-3', '1-2-4', '1-3-2', '1-3-4']) AS c
), per_race AS (
  SELECT 'f5_solid_3tan4' AS key, r.p, r.race_id,
    sum(CASE WHEN coalesce(cls.ref, '{}') && combos.boats THEN ${STAKE} WHEN r.combo_3tan = combos.c THEN coalesce(r.payout_3tan, 0) ELSE 0 END) AS ret,
    count(*) AS bets
  FROM r JOIN cls USING (race_id) CROSS JOIN combos
  WHERE cls.c1 = 'A1' AND cls.a1_out = 0
  GROUP BY 1, 2, 3
) ${AGG}`,
});

/** 期の行（またはその和）から回収率と区間。分散はレース単位の払戻（bets はレースごとに固定とみなす近似） */
export function roiOf(rows, z) {
  const sum = (k) => rows.reduce((a, r) => a + Number(r[k]), 0);
  const [races, bets, ret, retSq] = [sum("races"), sum("bets"), sum("ret"), sum("ret_sq")];
  if (races === 0 || bets === 0) throw new Error("行が空の期を回収率にしない");
  const mean = ret / races;
  const variance = Math.max(retSq / races - mean * mean, 0);
  const roi = ret / (bets * STAKE);
  const se = Math.sqrt(races * variance) / (bets * STAKE);
  return { races, bets, roi, lo: roi - z * se, hi: roi + z * se };
}

/** 事前の登録の判定: 3期とも点が100%以上、かつ期2＋期3の Bonferroni 区間の下限が90%以上 */
export function verdictOf(byPeriod, later) {
  const allAbove = ["p1", "p2", "p3"].every((p) => byPeriod[p]?.roi >= 1);
  return allAbove && later.lo >= 0.9 ? "候補（前向きの記録へ）" : "越えない";
}

export function summarize(raw) {
  const keys = [...new Set(raw.map((r) => r.key))].sort();
  return keys.map((key) => {
    const mine = raw.filter((r) => r.key === key);
    const periods = ["p1", "p2", "p3"].filter((p) => mine.some((r) => r.p === p));
    const byPeriod = Object.fromEntries(periods.map((p) => [p, roiOf(mine.filter((r) => r.p === p), Z_PERIOD)]));
    const later = roiOf(mine.filter((r) => r.p !== "p1"), Z_BONFERRONI_K5);
    return { key, ...byPeriod, p2p3_bonferroni: later, verdict: key.startsWith("f") ? verdictOf(byPeriod, later) : "基準" };
  });
}

function query(sql) {
  const out = execFileSync("node", ["scripts/db/ro-query.js", "--json", "--limit", "100", sql], { encoding: "utf8" });
  return JSON.parse(out).rows;
}

function main() {
  const raw = process.argv.includes("--summarize")
    ? JSON.parse(readFileSync(OUT, "utf8")).raw
    : Object.values(QUERIES).flatMap(query);
  const summary = summarize(raw);
  const rows = (xs) => xs.map((x) => "    " + JSON.stringify(x)).join(",\n");
  writeFileSync(OUT, `{\n  "generatedAt": "${new Date().toISOString()}",\n  "summary": [\n${rows(summary)}\n  ],\n  "raw": [\n${rows(raw)}\n  ]\n}\n`);
  const pct = (x) => (x * 100).toFixed(1);
  for (const o of summary) {
    const cell = (p) => (o[p] ? `${pct(o[p].roi)} [${pct(o[p].lo)}, ${pct(o[p].hi)}] n=${o[p].races}` : "—");
    console.log([o.key, `p1 ${cell("p1")}`, `p2 ${cell("p2")}`, `p3 ${cell("p3")}`, `p2+p3(K5) ${pct(o.p2p3_bonferroni.roi)} [${pct(o.p2p3_bonferroni.lo)}, ${pct(o.p2p3_bonferroni.hi)}]`, o.verdict].join("\t"));
  }
}

main();
