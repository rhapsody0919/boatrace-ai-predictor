-- 219: ST 考察のベースラインと逃げシミュレーションの前集計を facts（race_facts・run_facts）から数える関数を、別名で2本足す
--
-- 背景: レーン F（前集計の元を facts に替える、docs/design/past-data-backfill/plan.md §7、ADR-0113）の B 組。
--   今の関数（094 の compute_st_course_baseline・compute_nige_second_by_course）は古い表を JOIN している。
--   案と審査は docs/design/course-baseline-facts/db-draft.md（system-architect 2026-12-01「直して進める」、P1 は直した）。
-- 差し替えずに別名で足す: 古い版の書き手（最大約12時間動く）は古い関数を呼び続けられる。書き手の切り替えは適用の後の別の PR。
-- 期間は今と同じ（era = 'main' の全期間、2025-12-03〜）。式は 094 と同じで、変えるのは元の列だけ。
-- 適用の前の照合（窓口、claude_ro、2026-12-02 05:15 JST、昨日まで）:
--   ST の入力: 同じ 334,615 艇、course・他の列の差 0。片方だけは本体の表の 2025-12-03 より前 72・actual_course が NULL で entry_course がある艇 862（どちらも案の想定どおり）
--   逃げの入力: 同じ 55,778 レース、差 0。片方だけは 2025-12-03 より前 12・actual_course_1 が NULL のレース 144（想定どおり）
--   読みの時間（EXPLAIN ANALYZE）: ST 221ms・逃げ 377ms（書き手の上限 8秒より十分短い）
-- 戻し方: DROP FUNCTION public.compute_st_course_baseline_facts(); DROP FUNCTION public.compute_nige_second_by_course_facts();（どこからも呼ばれていない）

BEGIN;

SET LOCAL lock_timeout = '10s';

-- ST考察のベースライン（コース×級の24セル）を run_facts から数える。式は 094 の compute_st_course_baseline と同じ
CREATE OR REPLACE FUNCTION public.compute_st_course_baseline_facts()
RETURNS TABLE (
  course SMALLINT, grade TEXT, window_start DATE, window_end DATE, window_days SMALLINT,
  runs INTEGER, avg_st NUMERIC, stable_rate NUMERIC, late_rate NUMERIC,
  breakout_count INTEGER, breakout_rate NUMERIC, st_histogram JSONB
)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
WITH j AS (
  SELECT
    r.race_id, r.boat_number, r.is_flying, r.start_timing::numeric AS st, r.course, r.racer_class AS grade, r.race_date,
    MIN(r.start_timing::numeric) FILTER (WHERE NOT r.is_flying) OVER (PARTITION BY r.race_id) AS best,
    MIN(r.start_timing::numeric) FILTER (WHERE NOT r.is_flying) OVER (
      PARTITION BY r.race_id ORDER BY r.course
      ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
    ) AS inner_min
  FROM public.run_facts r
  WHERE r.race_id >= '2025-12-03'  -- PK の範囲で読む（era='main' と同じ集合: 212 の CHECK）
    AND r.era = 'main'
    AND r.start_timing IS NOT NULL
    AND r.course BETWEEN 1 AND 6
    AND r.racer_class IS NOT NULL
),
win AS (SELECT MIN(race_date) AS ws, MAX(race_date) AS we FROM j)
SELECT
  j.course::SMALLINT,
  j.grade::TEXT,
  w.ws,
  w.we,
  (w.we - w.ws + 1)::SMALLINT,
  COUNT(*)::INTEGER,
  ROUND(AVG(j.st), 3),
  ROUND(AVG(CASE WHEN j.st - j.best <= 0.05 THEN 1 ELSE 0 END) * 100, 2),
  ROUND(AVG(CASE WHEN j.st - j.best >= 0.10 THEN 1 ELSE 0 END) * 100, 2),
  CASE WHEN j.course = 1 THEN NULL
       ELSE COUNT(*) FILTER (WHERE j.inner_min IS NOT NULL AND j.st <= j.inner_min - 0.07)::INTEGER
  END,
  CASE WHEN j.course = 1 THEN NULL
       WHEN COUNT(*) FILTER (WHERE j.inner_min IS NOT NULL) = 0 THEN NULL
       ELSE ROUND(
         COUNT(*) FILTER (WHERE j.inner_min IS NOT NULL AND j.st <= j.inner_min - 0.07)::numeric
         / COUNT(*) FILTER (WHERE j.inner_min IS NOT NULL) * 100, 2)
  END,
  jsonb_build_object(
    '0.00', COUNT(*) FILTER (WHERE j.st < 0.05),
    '0.05', COUNT(*) FILTER (WHERE j.st >= 0.05 AND j.st < 0.10),
    '0.10', COUNT(*) FILTER (WHERE j.st >= 0.10 AND j.st < 0.15),
    '0.15', COUNT(*) FILTER (WHERE j.st >= 0.15 AND j.st < 0.20),
    '0.20', COUNT(*) FILTER (WHERE j.st >= 0.20 AND j.st < 0.25),
    '0.25', COUNT(*) FILTER (WHERE j.st >= 0.25 AND j.st < 0.30),
    '0.30+', COUNT(*) FILTER (WHERE j.st >= 0.30)
  )
FROM j CROSS JOIN win w
WHERE NOT j.is_flying
GROUP BY j.course, j.grade, w.ws, w.we
ORDER BY j.course, j.grade;
$$;

REVOKE ALL ON FUNCTION public.compute_st_course_baseline_facts() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_st_course_baseline_facts() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compute_st_course_baseline_facts() TO service_role;

-- 逃げシミュレーション（会場×2着コース）を race_facts・run_facts から数える。式は 094 の compute_nige_second_by_course と同じ
CREATE OR REPLACE FUNCTION public.compute_nige_second_by_course_facts()
RETURNS TABLE (
  venue_code SMALLINT, second_course SMALLINT, window_start DATE, window_end DATE, window_days SMALLINT,
  total_races INTEGER, nige_races INTEGER, second_count INTEGER, second_rate NUMERIC, exacta_rate NUMERIC
)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
WITH base AS MATERIALIZED (
  -- 分母は「1着・2着があり、1号艇の進入が取れたレース」（094 と同じ。actual_course_1 IS NOT NULL の代わりに1号艇の course）
  SELECT f.venue_code, f.race_date, f.technique,
    MAX(r.course) FILTER (WHERE r.boat_number = f.finish_order[1]) AS first_course,
    MAX(r.course) FILTER (WHERE r.boat_number = f.finish_order[2]) AS second_course,
    MAX(r.course) FILTER (WHERE r.boat_number = 1) AS course_of_boat1
  FROM public.race_facts f
  JOIN public.run_facts r ON r.race_id = f.race_id
  WHERE f.race_id >= '2025-12-03' AND r.race_id >= '2025-12-03'  -- PK の範囲で読む
    AND f.era = 'main' AND f.has_result AND f.finish_order[2] IS NOT NULL
  GROUP BY f.race_id, f.venue_code, f.race_date, f.technique, f.finish_order
),
flagged AS MATERIALIZED (
  SELECT b.venue_code, b.race_date,
    (b.technique = '逃げ' AND b.first_course = 1) AS is_nige,
    b.second_course
  FROM base b
  WHERE b.course_of_boat1 IS NOT NULL
),
win AS (SELECT MIN(race_date) AS ws, MAX(race_date) AS we FROM flagged),
venue_tot AS (
  SELECT venue_code,
    COUNT(*)::INTEGER AS total_races,
    COUNT(*) FILTER (WHERE is_nige)::INTEGER AS nige_races
  FROM flagged GROUP BY venue_code
)
SELECT
  f.venue_code::SMALLINT,
  f.second_course::SMALLINT,
  w.ws,
  w.we,
  (w.we - w.ws + 1)::SMALLINT,
  v.total_races,
  v.nige_races,
  COUNT(*)::INTEGER,
  ROUND(COUNT(*)::numeric / v.nige_races * 100, 2),
  ROUND(COUNT(*)::numeric / v.total_races * 100, 2)
FROM flagged f
JOIN venue_tot v ON v.venue_code = f.venue_code
CROSS JOIN win w
WHERE f.is_nige AND f.second_course BETWEEN 2 AND 6
GROUP BY f.venue_code, f.second_course, w.ws, w.we, v.total_races, v.nige_races
ORDER BY f.venue_code, f.second_course;
$$;

REVOKE ALL ON FUNCTION public.compute_nige_second_by_course_facts() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_nige_second_by_course_facts() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compute_nige_second_by_course_facts() TO service_role;

COMMIT;
