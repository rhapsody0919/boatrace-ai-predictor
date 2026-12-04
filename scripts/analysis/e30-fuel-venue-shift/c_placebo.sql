-- E30-c（審査の後の版、12/4）。年の揺れ τ² のためのプラセボ: E30 の前（kb だけ）の毎年の同じ季節 [y-04-15, y-10-15) を、24場×2019〜2025 で数える。読み取りだけ
-- 判定は前年との差から、その年の全会場の平均の差を引いた残りの分散を使う。races は kb の欠けた年を見つけるためにも使う
SELECT f.venue_code AS v, extract(year FROM f.race_date)::int AS y,
  count(DISTINCT f.race_id) AS races,
  count(*) FILTER (WHERE x.course = 1) AS s1, count(*) FILTER (WHERE x.course = 1 AND x.finish_rank = 1) AS w1,
  count(x.start_timing) FILTER (WHERE NOT coalesce(x.is_flying, false) AND NOT coalesce(x.is_late_start, false)) AS st_n,
  round(sum(x.start_timing) FILTER (WHERE NOT coalesce(x.is_flying, false) AND NOT coalesce(x.is_late_start, false)), 3) AS st_sum,
  round(sum(x.start_timing ^ 2) FILTER (WHERE NOT coalesce(x.is_flying, false) AND NOT coalesce(x.is_late_start, false)), 4) AS st_sumsq
FROM race_facts f JOIN run_facts x ON x.race_id = f.race_id
WHERE f.era = 'kb' AND f.finish_order[1] IS NOT NULL
  AND to_char(f.race_date, 'MM-DD') >= '04-15' AND to_char(f.race_date, 'MM-DD') < '10-15'
GROUP BY 1, 2 ORDER BY 1, 2;
