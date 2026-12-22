-- 244: スリット隊形×コースの表（226）に、毎晩作る12通りの答えの表を足し、匿名の RPC は表の1行を返すだけにする
--
-- 背景: get_slit_course_board は匿名が開くたび・切り替えるたびに全期間（2,822日・112,880行）を集計していた（2回目 782ms・
--   1回目 1,405ms）。答えは1日1回しか変わらず12通り（級4×期間3）しかない。db-draft wt-all-venues-board §7（system-architect 2026-12-22）
--
-- 変更: 表 slit_course_board_cache を足す。226 の get_slit_course_board の本体をそのまま compute_slit_course_board に移し、
--   service_role だけが呼べるようにする。get_slit_course_board は名前・引数・戻りの形を変えず、cache の1行を返す（無ければ 226 の
--   「まだ数えていない」の形）。適用の中で12行を1回作る（1つのトランザクションなので、空の cache が見える瞬間は無い）。
--
-- 適用前の確認（読み取り。claude_ro）:
--   SELECT to_regclass('public.slit_course_board_cache'), to_regprocedure('public.compute_slit_course_board(text,integer)');  -> NULL, NULL
--
-- 適用後の確認（読み取りのみ）:
--   SELECT board_class, period, source_to, refreshed_at FROM slit_course_board_cache ORDER BY 1, 2;  -> 12行
--   SELECT has_function_privilege('anon', 'public.compute_slit_course_board(text,integer)', 'execute'),
--          has_table_privilege('anon', 'public.slit_course_board_cache', 'insert');  -> false, false
--
-- 適用の後: 書き手の PR（毎晩の Cron と過去分の CLI が作り直す）を、上の確かめの後にマージする（先に本番に出ると毎回 error）
--
-- 戻し: db-draft wt-all-venues-board §7-7（書き手を戻した版が本番に出た後に当てる）
--
-- 検証: scripts/maintenance の verify-slit-course-board-cache-migration.js（PGlite、本番には接続しない）

SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE IF NOT EXISTS public.slit_course_board_cache (
  board_class  text        NOT NULL CHECK (board_class IN ('all', 'A1', 'A2', 'B')),
  period       text        NOT NULL CHECK (period IN ('90', '365', 'all')),
  payload      jsonb       NOT NULL,
  source_to    date,
  refreshed_at timestamptz NOT NULL,
  PRIMARY KEY (board_class, period)
);

ALTER TABLE public.slit_course_board_cache ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS slit_course_board_cache_read ON public.slit_course_board_cache;
CREATE POLICY slit_course_board_cache_read ON public.slit_course_board_cache FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.slit_course_board_cache FROM anon, authenticated;
GRANT SELECT ON public.slit_course_board_cache TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.slit_course_board_cache TO service_role;

-- 226 の get_slit_course_board の本体をそのまま（関数名と例外の文の頭だけ変える）
CREATE OR REPLACE FUNCTION public.compute_slit_course_board(p_class text, p_days integer)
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
    RAISE EXCEPTION 'compute_slit_course_board: p_class は all・A1・A2・B のどれか（%）', p_class;
  END IF;
  IF p_days IS NOT NULL AND p_days NOT IN (90, 365) THEN
    RAISE EXCEPTION 'compute_slit_course_board: p_days は 90・365・NULL（全期間）のどれか（%）', p_days;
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

REVOKE ALL ON FUNCTION public.compute_slit_course_board(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_slit_course_board(text, integer) FROM anon;
REVOKE ALL ON FUNCTION public.compute_slit_course_board(text, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.compute_slit_course_board(text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.get_slit_course_board(p_class text, p_days integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_classes text[];
  v_result jsonb;
BEGIN
  -- 引数の検査は 226 と同じ（画面の組み合わせを固定する）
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
  SELECT payload INTO v_result FROM public.slit_course_board_cache
   WHERE board_class = p_class AND period = COALESCE(p_days::text, 'all');
  IF v_result IS NULL THEN
    -- まだ作っていない。その場で集計せず、226 の「まだ数えていない」の形を返す（画面は「集計の準備中」を出し、キャッシュしない）
    RETURN jsonb_build_object('window_from', NULL, 'window_to', NULL, 'days_expected', 0, 'days_counted', 0, 'days_inconsistent', 0, 'venue_days', 0,
                              'rule_versions', '[]'::jsonb, 'forms', '[]'::jsonb);
  END IF;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_slit_course_board(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_slit_course_board(text, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.get_slit_course_board(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_slit_course_board(text, integer) TO service_role;

-- 12行を1回作る（以後は毎晩の書き手が作り直す）
INSERT INTO public.slit_course_board_cache (board_class, period, payload, source_to, refreshed_at)
SELECT c.board_class, p.period, b.payload, (b.payload->>'window_to')::date, now()
  FROM (VALUES ('all'), ('A1'), ('A2'), ('B')) AS c(board_class)
 CROSS JOIN (VALUES ('90', 90), ('365', 365), ('all', NULL::integer)) AS p(period, days)
 CROSS JOIN LATERAL (SELECT public.compute_slit_course_board(c.board_class, p.days) AS payload) AS b
ON CONFLICT (board_class, period) DO UPDATE
   SET payload = excluded.payload, source_to = excluded.source_to, refreshed_at = excluded.refreshed_at;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.slit_course_board_cache) <> 12 THEN
    RAISE EXCEPTION 'slit_course_board_cache が12行でない（%）', (SELECT count(*) FROM public.slit_course_board_cache);
  END IF;
END;
$$;
