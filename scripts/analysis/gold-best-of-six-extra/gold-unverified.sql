-- 金の枠（6艇の最良）の効き目: 35指標の外で、K・B に値の無い17指標を本番の DB の中で集計する（読み取りだけ。案、2026-12-13）
-- 形は scripts/analysis/gold-best-of-six/in-db-summary.sql と同じ（flag 以降の判定・期待・標準誤差の式は同じ。ST考察の特例と no_series・approx の列は落とした）
-- 窓口が読み取りの接続（MCP の execute_sql）で流す。SELECT だけ。時間切れなら params.inds を分けて回す（時間の上限は未確認）
-- 読み方（docs/design/gold-best-of-six/prereg.md の副の線）: use='判定' の h1・h2 で ci1v_lo が両方 2pt 以上、かつ boat1_share < 0.8 なら「金を付ける」
--   金の日 days_n が30未満なら区間を出さない（母数不足）。会場の行は記述だけ
-- 指標（画面の定義は 2026-12-13 に origin/master の src を読んだ物）:
--   local_3rate 当地3連率（公式）: race_entries.local_3rate。max・1桁。0 も比べる（基本情報の棒 barValues.js officialRateValue）
--   own_{nat|loc}_{ippan|sgg1}_{win|top2|top3|st}: 基本情報の棒で級（一般・SG/G1）を絞ったときの自社集計（期間は「公式」＝取れる全期間）
--     画面: getRacerScopedRaceStats（730日）→ filterRecords（当地は会場一致、ippan は race_grade='ippan'、sgg1 は 'SG','G1'。G2・G3・格なしは入らない）
--     → computeRates。1着率・2連対率・3連対率は max・1桁、平均ST は min・2桁（F と出遅れを除く）。走数6未満（ST は ST のある走6未満）は比べない
--     近似: 画面は同じ日の前のレースも含む。ここはレース日の730日前から前日まで。画面は欠場の走も走数に入れる（absent を外さない）。ここは race_entries の行を数える（同じ）
WITH params AS (SELECT DATE '2025-12-02' AS from_date, DATE '2026-12-08' AS to_date, ARRAY['local_3rate',
  'own_nat_ippan_win', 'own_nat_ippan_top2', 'own_nat_ippan_top3', 'own_nat_ippan_st',
  'own_nat_sgg1_win', 'own_nat_sgg1_top2', 'own_nat_sgg1_top3', 'own_nat_sgg1_st',
  'own_loc_ippan_win', 'own_loc_ippan_top2', 'own_loc_ippan_top3', 'own_loc_ippan_st',
  'own_loc_sgg1_win', 'own_loc_sgg1_top2', 'own_loc_sgg1_top3', 'own_loc_sgg1_st'] AS inds),
r AS (
  SELECT r.race_id, r.race_date, r.venue_code, rr.rank1, rr.rank2, rr.rank3
  FROM races r CROSS JOIN params p
  JOIN race_results rr ON rr.race_id = r.race_id AND NOT COALESCE(rr.is_cancelled, false) AND NOT COALESCE(rr.is_no_race, false)
  WHERE r.race_date BETWEEN p.from_date AND p.to_date
),
e AS (  -- 欠場の艇を外した出走（対象の艇）
  SELECT r.*, e.boat_number, e.racer_id, e.local_3rate
  FROM r JOIN race_entries e ON e.race_id = r.race_id
  LEFT JOIN exhibition_data x ON x.race_id = r.race_id AND x.boat_number = e.boat_number
  WHERE NOT COALESCE(x.is_absent, false)
),
hist AS (  -- 過去の走（級の分かる走だけ。対象の期間の730日前から）
  SELECT re.racer_id, rc.race_date, rc.venue_code,
    CASE WHEN rc.race_grade = 'ippan' THEN 'ippan' ELSE 'sgg1' END AS bucket,
    (rr.rank1 = re.boat_number)::int AS w1, (re.boat_number IN (rr.rank1, rr.rank2))::int AS w2,
    (re.boat_number IN (rr.rank1, rr.rank2, rr.rank3))::int AS w3,
    CASE WHEN NOT COALESCE(s.is_flying, false) AND s.is_late_start IS NOT TRUE THEN s.start_timing END AS st
  FROM race_entries re CROSS JOIN params p
  JOIN races rc ON rc.race_id = re.race_id
  JOIN race_results rr ON rr.race_id = re.race_id AND NOT COALESCE(rr.is_cancelled, false) AND NOT COALESCE(rr.is_no_race, false)
  LEFT JOIN race_start_timings s ON s.race_id = re.race_id AND s.boat_number = re.boat_number
  WHERE rc.race_date BETWEEN p.from_date - 730 AND p.to_date AND rc.race_grade IN ('ippan', 'SG', 'G1')
),
combos AS (SELECT * FROM (VALUES ('nat', 'ippan'), ('nat', 'sgg1'), ('loc', 'ippan'), ('loc', 'sgg1')) c(scope, bucket)),
u AS (
  SELECT c.scope, c.bucket, 1 AS tgt, e.race_id, e.boat_number, e.racer_id,
    CASE WHEN c.scope = 'loc' THEN e.venue_code ELSE 0 END AS vk, e.race_date,
    NULL::int AS w1, NULL::int AS w2, NULL::int AS w3, NULL::numeric AS st, 0 AS one
  FROM e CROSS JOIN combos c
  UNION ALL
  SELECT c.scope, c.bucket, 0, NULL, NULL, h.racer_id, CASE WHEN c.scope = 'loc' THEN h.venue_code ELSE 0 END, h.race_date,
    h.w1, h.w2, h.w3, h.st, 1
  FROM hist h JOIN combos c ON c.bucket = h.bucket
),
agg AS (
  SELECT * FROM (
    SELECT scope, bucket, tgt, race_id, boat_number,
      sum(one) OVER w AS n, sum(w1) OVER w AS k1, sum(w2) OVER w AS k2, sum(w3) OVER w AS k3,
      sum(st) OVER w AS st_sum, count(st) OVER w AS st_n
    FROM u
    WINDOW w AS (PARTITION BY scope, bucket, racer_id, vk ORDER BY race_date
      RANGE BETWEEN INTERVAL '730 days' PRECEDING AND INTERVAL '1 day' PRECEDING)
  ) t WHERE tgt = 1
),
vals AS (  -- 対象の艇 × 指標の値（比べない艇は NULL）
  SELECT e.race_id, e.boat_number, 'local_3rate' AS ind, e.local_3rate::numeric AS val, 'max' AS dir, 1 AS dg FROM e
  UNION ALL
  SELECT a.race_id, a.boat_number, 'own_' || a.scope || '_' || a.bucket || '_' || m.metric, m.val, m.dir, m.dg
  FROM agg a CROSS JOIN LATERAL (VALUES
    ('win', CASE WHEN a.n >= 6 THEN 100.0 * a.k1 / a.n END, 'max', 1),
    ('top2', CASE WHEN a.n >= 6 THEN 100.0 * a.k2 / a.n END, 'max', 1),
    ('top3', CASE WHEN a.n >= 6 THEN 100.0 * a.k3 / a.n END, 'max', 1),
    ('st', CASE WHEN a.st_n >= 6 THEN a.st_sum / a.st_n END, 'min', 2)
  ) m(metric, val, dir, dg)
),
long AS (  -- score は大きいほど良いにそろえた丸めの値
  SELECT e.race_id, e.race_date, e.venue_code, e.boat_number,
    (e.rank1 = e.boat_number)::int AS y1, (e.boat_number IN (e.rank1, e.rank2, e.rank3))::int AS y3, v.ind,
    CASE WHEN v.dir = 'min' THEN -round(v.val, v.dg) ELSE round(v.val, v.dg) END AS score
  FROM e JOIN vals v ON v.race_id = e.race_id AND v.boat_number = e.boat_number
  CROSS JOIN params p WHERE v.ind = ANY (p.inds)
),
flag AS (
  SELECT *, CASE WHEN score IS NULL THEN 0 ELSE (score = best AND best <> worst)::int END AS gold
  FROM (SELECT *, max(score) OVER (PARTITION BY race_id, ind) AS best, min(score) OVER (PARTITION BY race_id, ind) AS worst,
      count(score) OVER (PARTITION BY race_id, ind) AS n_val,
      row_number() OVER (PARTITION BY race_id, ind ORDER BY boat_number) AS rn,
      min(race_date) FILTER (WHERE score IS NOT NULL) OVER (PARTITION BY ind) AS lo,
      max(race_date) FILTER (WHERE score IS NOT NULL) OVER (PARTITION BY ind) AS hi FROM long) z
  WHERE n_val > 0
),
cells AS (
  SELECT f.ind, s.scope, f.race_date, f.boat_number, f.gold, f.score IS NOT NULL AS has_v,
    count(*) AS n, sum(f.y1) AS k1, sum(f.y3) AS k3, sum((f.rn = 1)::int) AS races
  FROM flag f CROSS JOIN LATERAL (VALUES ('all'),
    (CASE WHEN f.race_date < f.lo + (f.hi - f.lo + 1) / 2 THEN 'h1' ELSE 'h2' END),
    ('v' || lpad(f.venue_code::text, 2, '0'))) s(scope)
  GROUP BY 1, 2, 3, 4, 5, 6
),
base AS (
  SELECT ind, scope, boat_number, sum(k1)::numeric / sum(n) AS e1, sum(k3)::numeric / sum(n) AS e3,
    sum(k1) FILTER (WHERE has_v)::numeric / NULLIF(sum(n) FILTER (WHERE has_v), 0) AS e1v
  FROM cells GROUP BY 1, 2, 3
),
days AS (
  SELECT c.ind, c.scope, c.race_date, sum(c.n) AS nd, sum(c.k1 - c.n * b.e1) AS d1, sum(c.k3 - c.n * b.e3) AS d3,
    sum(c.k1 - c.n * b.e1v) AS d1v
  FROM cells c JOIN base b USING (ind, scope, boat_number) WHERE c.gold = 1 GROUP BY 1, 2, 3
),
ex AS (
  SELECT ind, scope, count(*) AS g, sum(nd) AS n, sum(d1) / sum(nd) AS x1, sum(d3) / sum(nd) AS x3, sum(d1v) / sum(nd) AS x1v
  FROM days GROUP BY 1, 2
),
se AS (  -- 日ごとのまとまりの頑健な標準誤差。金の日が30未満なら出さない（30は目安、根拠なし）
  SELECT d.ind, d.scope,
    CASE WHEN x.g >= 30 THEN sqrt(x.g::numeric / (x.g - 1) * sum((d.d1 - x.x1 * d.nd) ^ 2)) / x.n END AS s1,
    CASE WHEN x.g >= 30 THEN sqrt(x.g::numeric / (x.g - 1) * sum((d.d3 - x.x3 * d.nd) ^ 2)) / x.n END AS s3,
    CASE WHEN x.g >= 30 THEN sqrt(x.g::numeric / (x.g - 1) * sum((d.d1v - x.x1v * d.nd) ^ 2)) / x.n END AS s1v
  FROM days d JOIN ex x USING (ind, scope) GROUP BY d.ind, d.scope, x.g, x.n, x.x1, x.x3, x.x1v
)
SELECT c.ind, c.scope, CASE WHEN c.scope IN ('h1', 'h2') THEN '判定' WHEN c.scope = 'all' THEN '全体' ELSE '記述' END AS use,
  min(c.race_date) AS from_date, max(c.race_date) AS to_date, x.g AS days_n, sum(c.races) AS races,
  sum(c.n) FILTER (WHERE c.gold = 1) AS gold_n, sum(c.k1) FILTER (WHERE c.gold = 1) AS gold_k1, sum(c.k3) FILTER (WHERE c.gold = 1) AS gold_k3,
  round(100 * (sum(c.k1) FILTER (WHERE c.gold = 1) - x.n * x.x1) / x.n, 1) AS gold_exp1_pct,
  round(100 * x.x1, 1) AS excess1_pt, round(100 * (x.x1 - 1.96 * s.s1), 1) AS ci1_lo, round(100 * (x.x1 + 1.96 * s.s1), 1) AS ci1_hi,
  round(x.x1 / NULLIF(s.s1, 0), 2) AS z1,
  round(100 * x.x1v, 1) AS excess1v_pt, round(100 * (x.x1v - 1.96 * s.s1v), 1) AS ci1v_lo, round(100 * (x.x1v + 1.96 * s.s1v), 1) AS ci1v_hi,
  round(100 * x.x3, 1) AS excess3_pt, round(100 * (x.x3 - 1.96 * s.s3), 1) AS ci3_lo, round(100 * (x.x3 + 1.96 * s.s3), 1) AS ci3_hi,
  round(x.x3 / NULLIF(s.s3, 0), 2) AS z3,
  round(sum(c.n) FILTER (WHERE c.gold = 1 AND c.boat_number = 1)::numeric / NULLIF(sum(c.n) FILTER (WHERE c.gold = 1), 0), 3) AS boat1_share,
  sum(c.n) FILTER (WHERE c.gold = 0) AS other_n, sum(c.k1) FILTER (WHERE c.gold = 0) AS other_k1, sum(c.k3) FILTER (WHERE c.gold = 0) AS other_k3
FROM cells c LEFT JOIN ex x USING (ind, scope) LEFT JOIN se s USING (ind, scope)
GROUP BY c.ind, c.scope, x.g, x.n, x.x1, x.x3, x.x1v, s.s1, s.s3, s.s1v
ORDER BY c.ind, c.scope;
