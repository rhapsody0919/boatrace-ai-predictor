-- 221: 機力指数（BOA-265）の材料を、会場・機の組でまとめて1本で返す RPC（データのキャッシュ 段3、ADR-0116）
-- 案と審査: docs/design/motor-power-index-rpc/db-draft.md（system-architect 2026-12-03「直せば推せる」、P1・P2 は反映済み）。窓口が SQL を写した
-- 確かめ: scripts/maintenance/verify-motor-power-sums-rpc.js（このファイルを PGlite に流し、今の JS の読みと同じ値・このレースより前だけ・NULL の扱いを見る）
-- 適用後の確かめ: db-draft.md §5（has_function_privilege・pg_proc の1行・PREPARE＋force_generic_plan の EXPLAIN）
-- 戻し: DROP FUNCTION IF EXISTS public.get_motor_power_sums(smallint, smallint[], date, text);（画面は今の読みに落ちる。表・データは変えない）
BEGIN;

SET LOCAL lock_timeout = '10s';

CREATE OR REPLACE FUNCTION public.get_motor_power_sums(
  p_venue_code SMALLINT,
  p_motor_numbers SMALLINT[],
  p_since DATE,
  p_before_race_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  motor_number SMALLINT,
  sample_count INTEGER,
  hits2 INTEGER,
  hits3 INTEGER,
  baseline_sum NUMERIC
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT
    re.motor_number,
    count(*)::INTEGER AS sample_count,
    (count(*) FILTER (WHERE rr.rank1 = re.boat_number OR rr.rank2 = re.boat_number))::INTEGER AS hits2,
    (count(*) FILTER (WHERE rr.rank1 = re.boat_number OR rr.rank2 = re.boat_number OR rr.rank3 = re.boat_number))::INTEGER AS hits3,
    sum(re.global_2rate) AS baseline_sum
  FROM public.races r
  JOIN public.race_entries re ON re.race_id = r.race_id
  JOIN public.race_results rr ON rr.race_id = r.race_id
  WHERE r.venue_code = p_venue_code
    AND r.race_date >= p_since
    AND (p_before_race_id IS NULL OR (
      r.race_date <= left(p_before_race_id, 10)::DATE
      AND r.race_id::TEXT < p_before_race_id COLLATE "C"
    ))
    AND re.motor_number = ANY (p_motor_numbers)
    AND re.global_2rate IS NOT NULL
  GROUP BY re.motor_number
  ORDER BY re.motor_number
$$;

REVOKE ALL ON FUNCTION public.get_motor_power_sums(SMALLINT, SMALLINT[], DATE, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_motor_power_sums(SMALLINT, SMALLINT[], DATE, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION public.get_motor_power_sums(SMALLINT, SMALLINT[], DATE, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_motor_power_sums(SMALLINT, SMALLINT[], DATE, TEXT) TO service_role;

COMMIT;
