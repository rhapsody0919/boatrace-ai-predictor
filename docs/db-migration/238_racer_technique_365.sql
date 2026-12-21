-- 238: racer_course_technique_stats に直近365日の4列を足す（オーナーが 2026-12-18 に窓口の会話で直接、作り手が作ってよいと承認＝窓口の報告。AGENTS.md 安全の3の例外）
-- 決まり手別の1着率ランキング（まくり・まくり差し・差し）の元の4列を racer_course_technique_stats に足し、compute_racer_course_technique_stats を作り直す
--   （設計: docs/design/racer-technique-ranking/db-draft.md、審査 system-architect 2026-12-17）。
-- 変更: 表に4列（runs_365・makuri_365・makurizashi_365・sashi_365。NOT NULL、既定値なし）と CHECK 2つ、関数の戻り値に同じ4列。既存の列・既存の式は変えない。冪等。
--   戻り値の列を足すので CREATE OR REPLACE は使えず、DROP FUNCTION → CREATE（search_path は CREATE の SET 句で書く。権限は付け直す）。
-- 事前（読み取り、窓口が 2026-12-17 に確かめ済み）: md5(prosrc) = 1326878b43067b711178bde03ed807e0（187 の注釈と一致）。winning_technique の表記は まくり・まくり差し・差し。races の最古は 2025-12-02。
-- 当てる時: 13:00 の日次（racer-course-technique-stats）の前後を外す。当てた直後から次の 13:00 までは全行 runs_365 = 0（読み手は全行0を「まだ集計していません」にする）。
-- 書き手（scripts/daily/update-racer-course-technique-stats.js）の新しい検査は、この適用の後に出す（先に出ると undefined <= n で毎日落ちる）。今の書き手は戻り値をそのまま upsert に渡すので、適用の後は検査なしでも通る。
-- 確かめ: scripts/maintenance/verify-racer-technique-365-migration.js（旧版と新版の旧19列が全部一致、4列の数え方、2回流して落ちない）。
-- 戻し（順を守る。逆にすると 13:00 の日次が落ちる）: ①検査を外した書き手を出し本番の sha で入ったことを確かめる → ②
--   BEGIN; SET LOCAL lock_timeout = '10s'; DROP FUNCTION IF EXISTS public.compute_racer_course_technique_stats(); （098 の本文で CREATE。SET search_path = public, pg_temp つき）
--   REVOKE ALL ON FUNCTION public.compute_racer_course_technique_stats() FROM PUBLIC; … FROM anon; … FROM authenticated; ALTER TABLE public.racer_course_technique_stats DROP COLUMN IF EXISTS runs_365, DROP COLUMN IF EXISTS makuri_365, DROP COLUMN IF EXISTS makurizashi_365, DROP COLUMN IF EXISTS sashi_365; COMMIT;
--   → ③13:00 の実行と window_end を確かめる。事後は proconfig が search_path=public, pg_temp、本文の md5 が 1326878b… に戻る。

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.racer_course_technique_stats
  ADD COLUMN IF NOT EXISTS runs_365        integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS makuri_365      integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS makurizashi_365 integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sashi_365       integer NOT NULL DEFAULT 0;
-- 既定値は残さない（将来この列を省いた書き手が黙って0を書かないように。既存の行は0のまま）
ALTER TABLE public.racer_course_technique_stats
  ALTER COLUMN runs_365 DROP DEFAULT,
  ALTER COLUMN makuri_365 DROP DEFAULT,
  ALTER COLUMN makurizashi_365 DROP DEFAULT,
  ALTER COLUMN sashi_365 DROP DEFAULT;

ALTER TABLE public.racer_course_technique_stats DROP CONSTRAINT IF EXISTS rcts_365_within_runs;
ALTER TABLE public.racer_course_technique_stats ADD CONSTRAINT rcts_365_within_runs CHECK (runs_365 >= 0 AND runs_365 <= runs);
ALTER TABLE public.racer_course_technique_stats DROP CONSTRAINT IF EXISTS rcts_365_techniques_within_runs;
ALTER TABLE public.racer_course_technique_stats ADD CONSTRAINT rcts_365_techniques_within_runs CHECK (
  makuri_365 >= 0 AND makurizashi_365 >= 0 AND sashi_365 >= 0 AND makuri_365 + makurizashi_365 + sashi_365 <= runs_365);

COMMENT ON COLUMN public.racer_course_technique_stats.runs_365 IS
  '今日（JST）−365日以降の、そのコースへの進入走数（決まり手別の1着率ランキングの母数。コース群の足し合わせは src/pure/racerTechniqueRanking.js）';
COMMENT ON COLUMN public.racer_course_technique_stats.makuri_365 IS 'runs_365 のうち、まくりで1着になった回数';
COMMENT ON COLUMN public.racer_course_technique_stats.makurizashi_365 IS 'runs_365 のうち、まくり差しで1着になった回数';
COMMENT ON COLUMN public.racer_course_technique_stats.sashi_365 IS 'runs_365 のうち、差しで1着になった回数';

DROP FUNCTION IF EXISTS public.compute_racer_course_technique_stats();

CREATE FUNCTION public.compute_racer_course_technique_stats()
RETURNS TABLE (
  racer_id         INTEGER,
  course           SMALLINT,
  window_start     DATE,
  window_end       DATE,
  window_days      SMALLINT,
  runs             INTEGER,
  nige_count       INTEGER,
  nige_rate        NUMERIC,
  nige_expected    NUMERIC,
  makuri_count     INTEGER,
  makuri_rate      NUMERIC,
  makuri_expected  NUMERIC,
  nigashi_count    INTEGER,
  nigashi_rate     NUMERIC,
  nigashi_expected NUMERIC,
  runs_90d         INTEGER,
  nige_rate_90d    NUMERIC,
  makuri_rate_90d  NUMERIC,
  nigashi_rate_90d NUMERIC,
  runs_365         INTEGER,
  makuri_365       INTEGER,
  makurizashi_365  INTEGER,
  sashi_365        INTEGER
)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
WITH base AS MATERIALIZED (
  SELECT
    ra.race_date,
    ra.venue_code,
    COALESCE(ra.race_grade, 'ippan') AS grade,
    e.racer_id,
    rr.winning_technique,
    (rr.rank1 = e.boat_number)       AS is_self_win,
    CASE e.boat_number
      WHEN 1 THEN rr.actual_course_1 WHEN 2 THEN rr.actual_course_2
      WHEN 3 THEN rr.actual_course_3 WHEN 4 THEN rr.actual_course_4
      WHEN 5 THEN rr.actual_course_5 WHEN 6 THEN rr.actual_course_6
    END AS course
  FROM races ra
  JOIN race_results rr ON rr.race_id = ra.race_id
  JOIN race_entries e  ON e.race_id  = ra.race_id
  WHERE rr.actual_course_1 IS NOT NULL
    AND rr.winning_technique IS NOT NULL AND rr.winning_technique <> ''
    AND COALESCE(rr.is_cancelled, false) = false
    AND COALESCE(rr.is_no_race, false)   = false
    AND COALESCE(e.is_absent, false)     = false
    AND e.racer_id IS NOT NULL
),
win AS (SELECT MIN(race_date) AS ws, MAX(race_date) AS we FROM base),
-- 各走に、その走の会場×グレード×コースのベースラインを付ける（母数不足はALLへフォールバック）
withbase AS MATERIALIZED (
  SELECT
    b.*,
    COALESCE(
      CASE WHEN g.runs >= 100 THEN g.nige_rate    END, al.nige_rate)    AS bl_nige,
    COALESCE(
      CASE WHEN g.runs >= 100 THEN g.makuri_rate  END, al.makuri_rate)  AS bl_makuri,
    COALESCE(
      CASE WHEN g.runs >= 100 THEN g.nigashi_rate END, al.nigashi_rate) AS bl_nigashi
  FROM base b
  LEFT JOIN venue_course_technique_baseline g
    ON g.venue_code = b.venue_code AND g.race_grade = b.grade AND g.course = b.course
  LEFT JOIN venue_course_technique_baseline al
    ON al.venue_code = b.venue_code AND al.race_grade = 'ALL' AND al.course = b.course
  WHERE b.course BETWEEN 1 AND 6
),
cutoff AS (SELECT ((now() AT TIME ZONE 'Asia/Tokyo')::date - 90) AS d90,
                  ((now() AT TIME ZONE 'Asia/Tokyo')::date - 365) AS d365)
SELECT
  w2.racer_id::INTEGER,
  w2.course::SMALLINT,
  win.ws,
  win.we,
  (win.we - win.ws + 1)::SMALLINT,
  COUNT(*)::INTEGER,
  -- 1コースのみ逃げの3列を持つ（CHECK制約 rcts_rate_by_course に合わせる）
  CASE WHEN w2.course = 1
       THEN COUNT(*) FILTER (WHERE w2.winning_technique = '逃げ' AND w2.is_self_win)::INTEGER END,
  CASE WHEN w2.course = 1
       THEN ROUND(COUNT(*) FILTER (WHERE w2.winning_technique = '逃げ' AND w2.is_self_win)::numeric
                  / COUNT(*) * 100, 2) END,
  CASE WHEN w2.course = 1 THEN ROUND(AVG(w2.bl_nige), 2) END,
  -- まくりは全コース共通（1コースは実測で常に0）
  COUNT(*) FILTER (WHERE w2.winning_technique = 'まくり' AND w2.is_self_win)::INTEGER,
  ROUND(COUNT(*) FILTER (WHERE w2.winning_technique = 'まくり' AND w2.is_self_win)::numeric
        / COUNT(*) * 100, 2),
  ROUND(AVG(w2.bl_makuri), 2),
  -- 2〜6コースのみ逃がしの3列を持つ
  CASE WHEN w2.course > 1
       THEN COUNT(*) FILTER (WHERE w2.winning_technique = '逃げ')::INTEGER END,
  CASE WHEN w2.course > 1
       THEN ROUND(COUNT(*) FILTER (WHERE w2.winning_technique = '逃げ')::numeric
                  / COUNT(*) * 100, 2) END,
  CASE WHEN w2.course > 1 THEN ROUND(AVG(w2.bl_nigashi), 2) END,
  -- 調子窓（直近90日）。母数0のときは率をNULLにする（CHECK制約 rcts_90d_rates_null_when_no_runs）
  COUNT(*) FILTER (WHERE w2.race_date >= c.d90)::INTEGER,
  CASE WHEN w2.course = 1 AND COUNT(*) FILTER (WHERE w2.race_date >= c.d90) > 0
       THEN ROUND(COUNT(*) FILTER (WHERE w2.race_date >= c.d90
                                     AND w2.winning_technique = '逃げ' AND w2.is_self_win)::numeric
                  / COUNT(*) FILTER (WHERE w2.race_date >= c.d90) * 100, 2) END,
  CASE WHEN COUNT(*) FILTER (WHERE w2.race_date >= c.d90) > 0
       THEN ROUND(COUNT(*) FILTER (WHERE w2.race_date >= c.d90
                                     AND w2.winning_technique = 'まくり' AND w2.is_self_win)::numeric
                  / COUNT(*) FILTER (WHERE w2.race_date >= c.d90) * 100, 2) END,
  CASE WHEN w2.course > 1 AND COUNT(*) FILTER (WHERE w2.race_date >= c.d90) > 0
       THEN ROUND(COUNT(*) FILTER (WHERE w2.race_date >= c.d90
                                     AND w2.winning_technique = '逃げ')::numeric
                  / COUNT(*) FILTER (WHERE w2.race_date >= c.d90) * 100, 2) END,
  -- 直近365日の窓（決まり手別の1着率ランキング。docs/design/racer-technique-ranking/db-draft.md）
  COUNT(*) FILTER (WHERE w2.race_date >= c.d365)::INTEGER,
  COUNT(*) FILTER (WHERE w2.race_date >= c.d365 AND w2.winning_technique = 'まくり' AND w2.is_self_win)::INTEGER,
  COUNT(*) FILTER (WHERE w2.race_date >= c.d365 AND w2.winning_technique = 'まくり差し' AND w2.is_self_win)::INTEGER,
  COUNT(*) FILTER (WHERE w2.race_date >= c.d365 AND w2.winning_technique = '差し' AND w2.is_self_win)::INTEGER
FROM withbase w2 CROSS JOIN win CROSS JOIN cutoff c
GROUP BY w2.racer_id, w2.course, win.ws, win.we;
$$;

REVOKE ALL ON FUNCTION public.compute_racer_course_technique_stats() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_racer_course_technique_stats() FROM anon;
REVOKE ALL ON FUNCTION public.compute_racer_course_technique_stats() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.compute_racer_course_technique_stats() TO service_role;

COMMENT ON FUNCTION public.compute_racer_course_technique_stats() IS
  'racer_course_technique_stats の全行を算出して返す（BOA-402）。venue_course_technique_baseline を読むため、compute_venue_course_technique_baseline() の結果を書き込んだ後に呼ぶこと。直近365日の4列（runs_365・makuri_365・makurizashi_365・sashi_365）を含む';

COMMIT;
