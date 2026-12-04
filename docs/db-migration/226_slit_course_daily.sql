-- 226: スリット隊形×コースの1着・2着以内・3着以内の日ごとの前集計（全国）と、読み手の RPC を足す
--   （候補④「全国・全場の表」の段3。docs/design/wt-all-venues-board/db-draft.md §2）
--
-- 背景: /winning-technique の「全国・全場の表」に、スリット隊形7形×コースの率を出す。前集計の表が無いので、
--   日ごと・1号艇の級ごと・形ごとの件数を書き手（毎晩のバッチ、後の PR）が持ち、読み手の RPC が期間と級で足す。
--   オーナー決定（2026-12-04、窓口の会話「全国だけで始めてよい」）: 会場では切り替えない（会場は印の表 slit_course_days だけ）。
--   同着は race_facts.finish_order の順で数える（data-scientist）。設計の審査: system-architect（2026-12-04、P1 2件を直した）。
--
-- 変更: 表を2つと関数を1つ足すだけ。既存の表・関数は変えない。冪等。書き手・読み手はまだ無い。
--   slit_course_daily: (race_date, boat1_class, form) ごとの件数。1日最大 5級×8形＝40行
--   slit_course_days : (race_date, venue_code) ごとの書き終わりの印（races_judged の和で書きかけの日を見分ける）
--   get_slit_course_board(p_class, p_days): 窓（表の最新の日まで 90・365日、NULL は全期間）と級（all・A1・A2・B）で足した jsonb を返す。
--     全会場の races_judged の和が all 行の races の和と合う日だけ数える。SECURITY INVOKER（表の SELECT が匿名に付くので読める）
--   anon・authenticated は表の SELECT と RPC の EXECUTE だけ。書き手は service_role。
--
-- 適用前の確認（読み取り。claude_ro）:
--   SELECT to_regclass('public.slit_course_daily'), to_regclass('public.slit_course_days'),
--          to_regprocedure('public.get_slit_course_board(text,integer)');
--   -> NULL, NULL, NULL
--
-- 適用後の確認（読み取りのみ）:
--   SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('slit_course_daily', 'slit_course_days');  -> 2行とも true
--   SELECT has_table_privilege('anon', 'public.slit_course_daily', 'select'), has_table_privilege('anon', 'public.slit_course_daily', 'insert'),
--          has_function_privilege('anon', 'public.get_slit_course_board(text,integer)', 'execute');  -> true, false, true
--   SELECT public.get_slit_course_board('all', 90);  -> forms が [] の空の jsonb（書き手の前）
--
-- 適用の後（db-draft §5）: 書き手の PR（mode は off）→ 過去分の CLI → 画面の前に、オーナーの SQL Editor で匿名の所要を測る（§3、1.5秒の目安）
--
-- 戻し（書き手を止めた後）:
--   BEGIN; SET LOCAL lock_timeout = '10s'; DROP FUNCTION IF EXISTS public.get_slit_course_board(text, integer);
--   DROP TABLE IF EXISTS public.slit_course_daily; DROP TABLE IF EXISTS public.slit_course_days; COMMIT;
--
-- 検証: scripts/maintenance の verify-slit-course-daily-migration.js（PGlite、本番には接続しない）

SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.slit_course_daily (
  race_date   date     NOT NULL,
  boat1_class text     NOT NULL CHECK (boat1_class IN ('A1', 'A2', 'B1', 'B2', 'none')),
  form        text     NOT NULL CHECK (form IN ('all', 'flat', 'wall', 'd2', 'd3', 'kado', 'd1', 'dash')),
  races       smallint NOT NULL CHECK (races >= 0),
  first_c1 smallint NOT NULL, first_c2 smallint NOT NULL, first_c3 smallint NOT NULL,
  first_c4 smallint NOT NULL, first_c5 smallint NOT NULL, first_c6 smallint NOT NULL,
  top2_c1  smallint NOT NULL, top2_c2  smallint NOT NULL, top2_c3  smallint NOT NULL,
  top2_c4  smallint NOT NULL, top2_c5  smallint NOT NULL, top2_c6  smallint NOT NULL,
  top3_c1  smallint NOT NULL, top3_c2  smallint NOT NULL, top3_c3  smallint NOT NULL,
  top3_c4  smallint NOT NULL, top3_c5  smallint NOT NULL, top3_c6  smallint NOT NULL,
  PRIMARY KEY (race_date, boat1_class, form),
  CHECK (0 <= first_c1 AND first_c1 <= top2_c1 AND top2_c1 <= top3_c1 AND top3_c1 <= races),
  CHECK (0 <= first_c2 AND first_c2 <= top2_c2 AND top2_c2 <= top3_c2 AND top3_c2 <= races),
  CHECK (0 <= first_c3 AND first_c3 <= top2_c3 AND top2_c3 <= top3_c3 AND top3_c3 <= races),
  CHECK (0 <= first_c4 AND first_c4 <= top2_c4 AND top2_c4 <= top3_c4 AND top3_c4 <= races),
  CHECK (0 <= first_c5 AND first_c5 <= top2_c5 AND top2_c5 <= top3_c5 AND top3_c5 <= races),
  CHECK (0 <= first_c6 AND first_c6 <= top2_c6 AND top2_c6 <= top3_c6 AND top3_c6 <= races)
);

CREATE TABLE IF NOT EXISTS public.slit_course_days (
  race_date     date     NOT NULL,
  venue_code    smallint NOT NULL CHECK (venue_code BETWEEN 1 AND 24),
  races_total   smallint NOT NULL CHECK (races_total >= 0),
  races_judged  smallint NOT NULL CHECK (races_judged >= 0 AND races_judged <= races_total),
  excluded      jsonb    NOT NULL,
  rule_version  smallint NOT NULL,
  computed_at   timestamptz NOT NULL,
  PRIMARY KEY (race_date, venue_code)
);

ALTER TABLE public.slit_course_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slit_course_days  ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS slit_course_daily_read ON public.slit_course_daily;
CREATE POLICY slit_course_daily_read ON public.slit_course_daily FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS slit_course_days_read ON public.slit_course_days;
CREATE POLICY slit_course_days_read ON public.slit_course_days FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.slit_course_daily FROM anon, authenticated;
REVOKE ALL ON public.slit_course_days FROM anon, authenticated;
GRANT SELECT ON public.slit_course_daily TO anon, authenticated;
GRANT SELECT ON public.slit_course_days TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.slit_course_daily TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.slit_course_days TO service_role;

CREATE OR REPLACE FUNCTION public.get_slit_course_board(p_class text, p_days integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_classes text[];
  v_to date;
  v_from date;
  v_result jsonb;
BEGIN
  v_classes := CASE p_class
    WHEN 'all' THEN ARRAY['A1','A2','B1','B2','none']
    WHEN 'A1' THEN ARRAY['A1']
    WHEN 'A2' THEN ARRAY['A2']
    WHEN 'B'  THEN ARRAY['B1','B2']
    ELSE NULL END;
  IF v_classes IS NULL THEN
    RAISE EXCEPTION 'get_slit_course_board: p_class は all・A1・A2・B のどれか（%）', p_class;
  END IF;
  IF p_days IS NOT NULL AND p_days NOT IN (90, 365) THEN
    RAISE EXCEPTION 'get_slit_course_board: p_days は 90・365・NULL（全期間）のどれか（%）', p_days;
  END IF;
  SELECT max(race_date) INTO v_to FROM public.slit_course_days;
  IF v_to IS NULL THEN
    RETURN jsonb_build_object('window_from', NULL, 'window_to', NULL, 'days_expected', 0, 'days_counted', 0, 'days_inconsistent', 0, 'venue_days', 0,
                              'rule_versions', '[]'::jsonb, 'forms', '[]'::jsonb);
  END IF;
  v_from := CASE WHEN p_days IS NULL THEN (SELECT min(race_date) FROM public.slit_course_days) ELSE v_to - (p_days - 1) END;
  WITH d AS (  -- 日ごと。全会場の races_judged の和が、全国の all 行の和と合う日だけ数える
    SELECT s.race_date, count(*) AS venues, sum(s.races_judged) AS judged, min(s.rule_version) AS vmin, max(s.rule_version) AS vmax,
           COALESCE((SELECT sum(c.races) FROM public.slit_course_daily c WHERE c.race_date = s.race_date AND c.form = 'all'), 0) AS n_all
      FROM public.slit_course_days s
     WHERE s.race_date BETWEEN v_from AND v_to
     GROUP BY s.race_date
  ), good AS (
    SELECT race_date, venues FROM d WHERE n_all = judged
  ), cells AS (
    SELECT c.form, k.course, sum(c.races)::bigint AS races,
           sum(k.f)::bigint AS first_count, sum(k.t2)::bigint AS top2_count, sum(k.t3)::bigint AS top3_count
      FROM public.slit_course_daily c
      JOIN good g ON g.race_date = c.race_date
      CROSS JOIN LATERAL (VALUES
        (1, c.first_c1, c.top2_c1, c.top3_c1), (2, c.first_c2, c.top2_c2, c.top3_c2),
        (3, c.first_c3, c.top2_c3, c.top3_c3), (4, c.first_c4, c.top2_c4, c.top3_c4),
        (5, c.first_c5, c.top2_c5, c.top3_c5), (6, c.first_c6, c.top2_c6, c.top3_c6)
      ) AS k(course, f, t2, t3)
     WHERE c.boat1_class = ANY (v_classes) AND c.race_date BETWEEN v_from AND v_to
     GROUP BY c.form, k.course
  ), by_form AS (
    SELECT form, max(races) AS races,
           jsonb_agg(first_count ORDER BY course) AS first, jsonb_agg(top2_count ORDER BY course) AS top2,
           jsonb_agg(top3_count ORDER BY course) AS top3
      FROM cells GROUP BY form
  )
  SELECT jsonb_build_object(
    'window_from', v_from,
    'window_to', v_to,
    'days_expected', (v_to - v_from + 1),
    'days_counted', (SELECT count(*) FROM good),
    'days_inconsistent', (SELECT count(*) FROM d) - (SELECT count(*) FROM good),
    'venue_days', COALESCE((SELECT sum(venues) FROM good), 0),
    'rule_versions', COALESCE((SELECT jsonb_agg(DISTINCT v) FROM (SELECT vmin AS v FROM d UNION SELECT vmax FROM d) x), '[]'::jsonb),
    'forms', COALESCE((SELECT jsonb_agg(jsonb_build_object('form', form, 'races', races, 'first', first, 'top2', top2, 'top3', top3)
                                         ORDER BY form) FROM by_form), '[]'::jsonb))
    INTO v_result;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_slit_course_board(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_slit_course_board(text, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.get_slit_course_board(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_slit_course_board(text, integer) TO service_role;
