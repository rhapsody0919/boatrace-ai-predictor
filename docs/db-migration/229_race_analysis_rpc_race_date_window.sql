-- 229: レース分析 RPC 4本の窓の起点を「見た日（UTC の今日）」から「レースの日（と今日の早い方）」へ（E-22、definition-unify）
--
-- 背景: 029 の4関数は cutoff を now() から数えるため、過去のレースを開くと窓が短くなり、
-- 90日（return_rate は 180日）より前のレースでは0件になる（docs/design/definition-unify/db-draft.md §1）。
-- 画面側の代わりの経路は #4381 でレースの日の起点に直済み。ここで RPC を揃える。
--
-- 変えるのは各関数の cutoff の CTE だけ（本文のほかの部分は 029 と同じ）。
--   起点 = LEAST(レースの日, UTC の今日) - N 日。race_id が形に合わないときは LEAST が NULL を無視して今日になる
--   （規則は src/pure の raceWindowStart と同じ）。有り得ない日付（2026-02-30-…）は ::date が 22008 で落ちる（DB に無い race_id だけ）
-- 関数の引数・戻りの形・キーは変えない。出ている版とも両立し、当てる順も自由。
-- CREATE OR REPLACE は SET を書かないと 187 の proconfig を NULL に戻すので、SET search_path = public, pg_temp を各関数に付ける。
-- GRANT は関数ごとに1文（verify:migration-rls、114番以降）。何度当てても同じ。
--
-- 戻し: 029 の4関数の本文を SET search_path = public, pg_temp と GRANT つきで CREATE OR REPLACE し直す
-- （029 の本文は 029_race_analysis_rpc.sql。戻した後の md5(prosrc) が 674d7322… / e21c5839… / cf461cf4… / 8db09765… に戻ることを確かめる）。

-- 1. 展示ST/本番STのズレ（BOA-153相当）
CREATE OR REPLACE FUNCTION get_race_st_predictability(p_race_id TEXT)
RETURNS JSON
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
WITH entries AS (
  SELECT boat_number, player_name, racer_id
  FROM race_entries
  WHERE race_id = p_race_id
),
cutoff AS (
  SELECT to_char(
    LEAST(
      CASE WHEN p_race_id ~ '^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}$' THEN left(p_race_id, 10)::date END,
      (now() AT TIME ZONE 'utc')::date
    ) - 90,
    'YYYY-MM-DD'
  ) AS d
),
today_ex AS (
  SELECT boat_number, start_timing
  FROM exhibition_data
  WHERE race_id = p_race_id
),
past AS (
  SELECT pe.race_id, pe.boat_number, pe.racer_id
  FROM race_entries pe
  CROSS JOIN cutoff c
  WHERE pe.racer_id IN (SELECT racer_id FROM entries WHERE racer_id IS NOT NULL)
    AND pe.race_id >= c.d
    AND pe.race_id < p_race_id
),
devs AS (
  SELECT p.racer_id, abs(rst.start_timing - ex.start_timing) AS dev
  FROM past p
  JOIN race_start_timings rst
    ON rst.race_id = p.race_id AND rst.boat_number = p.boat_number
  JOIN exhibition_data ex
    ON ex.race_id = p.race_id AND ex.boat_number = p.boat_number
  WHERE COALESCE(rst.is_flying, false) = false
    AND rst.start_timing IS NOT NULL
    AND ex.start_timing IS NOT NULL
),
agg AS (
  SELECT racer_id, avg(dev)::float AS avg_deviation, count(*)::int AS n
  FROM devs
  GROUP BY racer_id
)
SELECT COALESCE(json_agg(json_build_object(
  'boat_number', e.boat_number,
  'player_name', e.player_name,
  'racer_id', e.racer_id,
  'exhibition_st', t.start_timing,
  'avg_deviation', a.avg_deviation,
  'sample_count', COALESCE(a.n, 0)
) ORDER BY e.boat_number), '[]'::json)
FROM entries e
LEFT JOIN today_ex t ON t.boat_number = e.boat_number
LEFT JOIN agg a ON a.racer_id = e.racer_id;
$$;

GRANT EXECUTE ON FUNCTION get_race_st_predictability(TEXT) TO anon, authenticated;

-- 2. 選手別展示タイム推移（BOA-164相当）
CREATE OR REPLACE FUNCTION get_race_exhibition_trend(p_race_id TEXT)
RETURNS JSON
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
WITH entries AS (
  SELECT boat_number, player_name, racer_id
  FROM race_entries
  WHERE race_id = p_race_id
),
cutoff AS (
  SELECT to_char(
    LEAST(
      CASE WHEN p_race_id ~ '^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}$' THEN left(p_race_id, 10)::date END,
      (now() AT TIME ZONE 'utc')::date
    ) - 90,
    'YYYY-MM-DD'
  ) AS d
),
today_ex AS (
  SELECT boat_number, exhibition_time
  FROM exhibition_data
  WHERE race_id = p_race_id
),
past AS (
  SELECT pe.race_id, pe.boat_number, pe.racer_id
  FROM race_entries pe
  CROSS JOIN cutoff c
  WHERE pe.racer_id IN (SELECT racer_id FROM entries WHERE racer_id IS NOT NULL)
    AND pe.race_id >= c.d
    AND pe.race_id < p_race_id
),
times AS (
  SELECT p.racer_id, ex.exhibition_time
  FROM past p
  JOIN exhibition_data ex
    ON ex.race_id = p.race_id AND ex.boat_number = p.boat_number
  WHERE ex.exhibition_time IS NOT NULL
),
agg AS (
  SELECT racer_id, avg(exhibition_time)::float AS avg_time, count(*)::int AS n
  FROM times
  GROUP BY racer_id
)
SELECT COALESCE(json_agg(json_build_object(
  'boat_number', e.boat_number,
  'player_name', e.player_name,
  'racer_id', e.racer_id,
  'exhibition_time', t.exhibition_time,
  'avg_exhibition_time', a.avg_time,
  'sample_count', COALESCE(a.n, 0)
) ORDER BY e.boat_number), '[]'::json)
FROM entries e
LEFT JOIN today_ex t ON t.boat_number = e.boat_number
LEFT JOIN agg a ON a.racer_id = e.racer_id;
$$;

GRANT EXECUTE ON FUNCTION get_race_exhibition_trend(TEXT) TO anon, authenticated;

-- 3. 選手別決まり手傾向（BOA-165相当）
CREATE OR REPLACE FUNCTION get_race_technique_profile(p_race_id TEXT)
RETURNS JSON
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
WITH entries AS (
  SELECT boat_number, player_name, racer_id
  FROM race_entries
  WHERE race_id = p_race_id
),
cutoff AS (
  SELECT to_char(
    LEAST(
      CASE WHEN p_race_id ~ '^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}$' THEN left(p_race_id, 10)::date END,
      (now() AT TIME ZONE 'utc')::date
    ) - 90,
    'YYYY-MM-DD'
  ) AS d
),
wins AS (
  SELECT pe.racer_id, rr.winning_technique, count(*)::int AS cnt
  FROM race_entries pe
  JOIN race_results rr ON rr.race_id = pe.race_id
  CROSS JOIN cutoff c
  WHERE pe.racer_id IN (SELECT racer_id FROM entries WHERE racer_id IS NOT NULL)
    AND pe.race_id >= c.d
    AND pe.race_id < p_race_id
    AND rr.winning_technique IS NOT NULL
    AND rr.rank1 = pe.boat_number
  GROUP BY pe.racer_id, rr.winning_technique
),
totals AS (
  SELECT racer_id, sum(cnt)::int AS win_count
  FROM wins
  GROUP BY racer_id
)
SELECT COALESCE(json_agg(json_build_object(
  'boat_number', e.boat_number,
  'player_name', e.player_name,
  'racer_id', e.racer_id,
  'win_count', COALESCE(t.win_count, 0),
  'techniques', COALESCE((
    SELECT json_agg(json_build_object(
      'technique', w.winning_technique,
      'count', w.cnt,
      'percentage', w.cnt::float / t.win_count * 100
    ) ORDER BY w.cnt DESC, w.winning_technique)
    FROM wins w
    WHERE w.racer_id = e.racer_id
  ), '[]'::json)
) ORDER BY e.boat_number), '[]'::json)
FROM entries e
LEFT JOIN totals t ON t.racer_id = e.racer_id;
$$;

GRANT EXECUTE ON FUNCTION get_race_technique_profile(TEXT) TO anon, authenticated;

-- 4. 選手×艇番別 回収率（BOA-167相当）
CREATE OR REPLACE FUNCTION get_race_return_rate(p_race_id TEXT)
RETURNS JSON
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
WITH entries AS (
  SELECT boat_number, player_name, racer_id
  FROM race_entries
  WHERE race_id = p_race_id
),
cutoff AS (
  SELECT to_char(
    LEAST(
      CASE WHEN p_race_id ~ '^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}$' THEN left(p_race_id, 10)::date END,
      (now() AT TIME ZONE 'utc')::date
    ) - 180,
    'YYYY-MM-DD'
  ) AS d
),
past AS (
  SELECT pe.race_id, pe.boat_number, pe.racer_id
  FROM race_entries pe
  JOIN entries e
    ON e.racer_id = pe.racer_id AND e.boat_number = pe.boat_number
  CROSS JOIN cutoff c
  WHERE pe.race_id >= c.d
    AND pe.race_id < p_race_id
),
scored AS (
  SELECT p.racer_id, p.boat_number,
    count(*)::int AS n,
    sum(CASE WHEN rr.rank1 = p.boat_number THEN COALESCE(rr.payout_win, 0) ELSE 0 END) AS win_sum,
    sum(CASE WHEN rr.rank1 = p.boat_number THEN COALESCE(rr.payout_place_1, 0)
             WHEN rr.rank2 = p.boat_number THEN COALESCE(rr.payout_place_2, 0)
             ELSE 0 END) AS place_sum
  FROM past p
  JOIN race_results rr ON rr.race_id = p.race_id
  WHERE COALESCE(rr.is_cancelled, false) = false
    AND COALESCE(rr.is_no_race, false) = false
  GROUP BY p.racer_id, p.boat_number
)
SELECT COALESCE(json_agg(json_build_object(
  'boat_number', e.boat_number,
  'player_name', e.player_name,
  'racer_id', e.racer_id,
  'sample_count', COALESCE(s.n, 0),
  -- (合計払戻 / (サンプル数 × 100円)) × 100% = 合計払戻 / サンプル数
  'win_return_rate', CASE WHEN s.n > 0 THEN (s.win_sum::float / s.n) ELSE NULL END,
  'place_return_rate', CASE WHEN s.n > 0 THEN (s.place_sum::float / s.n) ELSE NULL END
) ORDER BY e.boat_number), '[]'::json)
FROM entries e
LEFT JOIN scored s ON s.racer_id = e.racer_id AND s.boat_number = e.boat_number;
$$;

GRANT EXECUTE ON FUNCTION get_race_return_rate(TEXT) TO anon, authenticated;
