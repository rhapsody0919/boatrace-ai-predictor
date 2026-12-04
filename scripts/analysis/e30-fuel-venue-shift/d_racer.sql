-- E30-d（審査の後の版、12/4）。選手の2年の窓を区切るかの線に要る値: f（2年の走のうち、公式の6場の E30 の後の割合）と、選手の ST の標準偏差・走の数。読み取りだけ
WITH t(v, s) AS (VALUES (6, DATE '2026-04-09'), (21, DATE '2026-04-16'), (13, DATE '2026-04-17'), (5, DATE '2026-04-18'), (18, DATE '2026-04-20'), (19, DATE '2026-04-29')
), runs AS (
  SELECT x.racer_id, x.course, x.finish_rank, x.start_timing, x.is_flying, x.is_late_start, (t.s IS NOT NULL AND f.race_date >= t.s) AS after_e30
  FROM run_facts x JOIN race_facts f ON f.race_id = x.race_id LEFT JOIN t ON t.v = f.venue_code
  WHERE f.race_date >= current_date - 730 AND f.finish_order[1] IS NOT NULL AND x.racer_id IS NOT NULL
), per AS (
  SELECT racer_id, count(*) AS n, avg(after_e30::int) AS f,
    count(start_timing) FILTER (WHERE NOT coalesce(is_flying, false) AND NOT coalesce(is_late_start, false)) AS st_n,
    stddev_samp(start_timing) FILTER (WHERE NOT coalesce(is_flying, false) AND NOT coalesce(is_late_start, false)) AS st_sd,
    count(*) FILTER (WHERE course = 1) AS n1
  FROM runs GROUP BY 1
)
SELECT count(*) AS racers_n100,
  round(percentile_cont(0.5) WITHIN GROUP (ORDER BY f)::numeric, 3) AS f_med, round(percentile_cont(0.9) WITHIN GROUP (ORDER BY f)::numeric, 3) AS f_p90,
  round(percentile_cont(0.5) WITHIN GROUP (ORDER BY st_n)::numeric, 0) AS st_n_med, round(percentile_cont(0.5) WITHIN GROUP (ORDER BY st_sd)::numeric, 4) AS st_sd_med,
  round(percentile_cont(0.5) WITHIN GROUP (ORDER BY n1)::numeric, 0) AS n1_med
FROM per WHERE n >= 100;
