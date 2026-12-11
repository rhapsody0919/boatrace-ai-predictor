-- 233: 枠別のコース別成績の全国の行（1着・2連・3連）と枠なり進入率の比べる相手のための、日ごとの数の表2つと書き手・読み手の関数3つ
--   （設計: docs/design/waku-national-window/db-draft.md、PR #4729。system-architect の審査 2回済み。ADR-0068 の追記）。
-- 経緯: AGENTS.md の安全の3「作り手はマイグレーションを作らない」の例外。オーナーが 2026-12-12 に窓口の会話で直接
--   「枠別の DB を変えるマイグレーションの PR を、窓口で作ってよい」と承認した。適用はオーナーの db-apply。
-- 変更: 表2つ（course_daily_counts・waku_nari_daily_counts）と関数3つを足すだけ。既存の表・関数（199 の get_course_win_rate_baseline を含む）は変えない。
--   冪等（IF NOT EXISTS・CREATE OR REPLACE。ポリシーは DROP POLICY IF EXISTS の後に作る）。書き手の cron と埋める CLI は別の PR。
-- 権限: 表は anon・authenticated が SELECT だけ。読み手2つは anon・authenticated・service_role が EXECUTE。書き手は service_role だけ。
-- 適用前（読み取り）: SELECT count(*) FROM pg_proc WHERE proname IN ('compute_course_daily_counts','get_course_rate_baseline','get_waku_nari_baseline'); 期待 0
--   SELECT to_regclass('public.course_daily_counts'), to_regclass('public.waku_nari_daily_counts'); 期待 null・null
-- 適用後・埋めた後の確認は PR 本文と db-draft.md §10。
-- 戻し: DROP FUNCTION IF EXISTS public.get_course_rate_baseline(DATE); DROP FUNCTION IF EXISTS public.get_waku_nari_baseline(DATE, SMALLINT);
--   DROP FUNCTION IF EXISTS public.compute_course_daily_counts(DATE, DATE); DROP TABLE IF EXISTS public.course_daily_counts; DROP TABLE IF EXISTS public.waku_nari_daily_counts;

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.course_daily_counts (
  race_date   DATE     NOT NULL,
  venue_code  SMALLINT NOT NULL CHECK (venue_code BETWEEN 1 AND 24),
  course      SMALLINT NOT NULL CHECK (course BETWEEN 1 AND 6),
  entries     INTEGER  NOT NULL CHECK (entries >= 0),
  wins        INTEGER  NOT NULL CHECK (wins BETWEEN 0 AND entries),
  top2        INTEGER  NOT NULL CHECK (top2 BETWEEN wins AND entries),
  top3        INTEGER  NOT NULL CHECK (top3 BETWEEN top2 AND entries),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (race_date, venue_code, course)
);
CREATE TABLE IF NOT EXISTS public.waku_nari_daily_counts (
  race_date   DATE     NOT NULL,
  venue_code  SMALLINT NOT NULL CHECK (venue_code BETWEEN 1 AND 24),
  boat        SMALLINT NOT NULL CHECK (boat BETWEEN 1 AND 6),
  entries     INTEGER  NOT NULL CHECK (entries >= 0),
  same        INTEGER  NOT NULL CHECK (same BETWEEN 0 AND entries),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (race_date, venue_code, boat)
);
ALTER TABLE public.course_daily_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waku_nari_daily_counts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS course_daily_counts_read ON public.course_daily_counts;
CREATE POLICY course_daily_counts_read ON public.course_daily_counts FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS waku_nari_daily_counts_read ON public.waku_nari_daily_counts;
CREATE POLICY waku_nari_daily_counts_read ON public.waku_nari_daily_counts FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT ON public.course_daily_counts, public.waku_nari_daily_counts TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_daily_counts, public.waku_nari_daily_counts TO service_role;
COMMENT ON TABLE public.course_daily_counts IS '日×会場×実進入コースの走数・1着・2連・3連（当社データ、中止・不成立・着順なしを除く）。読み手は窓を日で切って足す。毎晩の cron が数え直す';
COMMENT ON TABLE public.waku_nari_daily_counts IS '日×会場×枠番の走数と、枠番どおりに入った走数（当社データ、除外は course_daily_counts と同じ）。毎晩の cron が数え直す';

CREATE OR REPLACE FUNCTION public.compute_course_daily_counts(p_from DATE, p_to DATE)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_runs BIGINT;
  v_course_written INTEGER;
  v_course_deleted INTEGER;
  v_waku_written INTEGER;
  v_waku_deleted INTEGER;
BEGIN
  IF p_from IS NULL OR p_to IS NULL OR p_from >= p_to OR p_to - p_from > 62 THEN
    RAISE EXCEPTION 'compute_course_daily_counts: 期間が違う（from=%, to=%、1〜62日）', p_from, p_to;
  END IF;

  -- 走の並べ方は下の2つの CTE と同じ。画面の isUsableRaceResult（src/utils/raceResultUsable.js:8）と同じ除外:
  -- 不成立・rank1 なし。加えて中止・実進入コースなし（199 と同じ）
  SELECT count(*) INTO v_runs
  FROM public.races r
  JOIN public.race_results rr ON rr.race_id = r.race_id
  CROSS JOIN LATERAL (VALUES
    (1, rr.actual_course_1), (2, rr.actual_course_2), (3, rr.actual_course_3),
    (4, rr.actual_course_4), (5, rr.actual_course_5), (6, rr.actual_course_6)
  ) AS ac(boat, course)
  WHERE r.race_date >= p_from AND r.race_date < p_to
    AND r.cancellation_status IS DISTINCT FROM 'confirmed'
    AND rr.race_status IS DISTINCT FROM 'no_race'
    AND rr.rank1 IS NOT NULL
    AND ac.course BETWEEN 1 AND 6;

  WITH runs AS (
    SELECT r.race_date, r.venue_code, ac.boat, ac.course,
           (rr.rank1 = ac.boat) AS w,
           (ac.boat IN (rr.rank1, rr.rank2)) AS t2,
           (ac.boat IN (rr.rank1, rr.rank2, rr.rank3)) AS t3
    FROM public.races r
    JOIN public.race_results rr ON rr.race_id = r.race_id
    CROSS JOIN LATERAL (VALUES
      (1, rr.actual_course_1), (2, rr.actual_course_2), (3, rr.actual_course_3),
      (4, rr.actual_course_4), (5, rr.actual_course_5), (6, rr.actual_course_6)
    ) AS ac(boat, course)
    WHERE r.race_date >= p_from AND r.race_date < p_to
      AND r.cancellation_status IS DISTINCT FROM 'confirmed'
      AND rr.race_status IS DISTINCT FROM 'no_race'
      AND rr.rank1 IS NOT NULL
      AND ac.course BETWEEN 1 AND 6
  ),
  fresh AS (
    SELECT race_date, venue_code, course::SMALLINT AS course, COUNT(*)::INT AS entries,
           COUNT(*) FILTER (WHERE w)::INT AS wins, COUNT(*) FILTER (WHERE t2)::INT AS top2,
           COUNT(*) FILTER (WHERE t3)::INT AS top3
    FROM runs GROUP BY race_date, venue_code, course
  ),
  gone AS (
    DELETE FROM public.course_daily_counts d
    WHERE d.race_date >= p_from AND d.race_date < p_to
      AND NOT EXISTS (SELECT 1 FROM fresh f
                      WHERE f.race_date = d.race_date AND f.venue_code = d.venue_code AND f.course = d.course)
    RETURNING 1
  ),
  up AS (
    INSERT INTO public.course_daily_counts AS t (race_date, venue_code, course, entries, wins, top2, top3)
    SELECT race_date, venue_code, course, entries, wins, top2, top3 FROM fresh
    ON CONFLICT (race_date, venue_code, course) DO UPDATE
      SET entries = EXCLUDED.entries, wins = EXCLUDED.wins, top2 = EXCLUDED.top2, top3 = EXCLUDED.top3,
          updated_at = now()
      WHERE (t.entries, t.wins, t.top2, t.top3)
            IS DISTINCT FROM (EXCLUDED.entries, EXCLUDED.wins, EXCLUDED.top2, EXCLUDED.top3)
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM up), (SELECT count(*) FROM gone) INTO v_course_written, v_course_deleted;

  WITH runs AS (
    SELECT r.race_date, r.venue_code, ac.boat, ac.course
    FROM public.races r
    JOIN public.race_results rr ON rr.race_id = r.race_id
    CROSS JOIN LATERAL (VALUES
      (1, rr.actual_course_1), (2, rr.actual_course_2), (3, rr.actual_course_3),
      (4, rr.actual_course_4), (5, rr.actual_course_5), (6, rr.actual_course_6)
    ) AS ac(boat, course)
    WHERE r.race_date >= p_from AND r.race_date < p_to
      AND r.cancellation_status IS DISTINCT FROM 'confirmed'
      AND rr.race_status IS DISTINCT FROM 'no_race'
      AND rr.rank1 IS NOT NULL
      AND ac.course BETWEEN 1 AND 6
  ),
  fresh AS (
    SELECT race_date, venue_code, boat::SMALLINT AS boat, COUNT(*)::INT AS entries,
           COUNT(*) FILTER (WHERE course = boat)::INT AS same
    FROM runs GROUP BY race_date, venue_code, boat
  ),
  gone AS (
    DELETE FROM public.waku_nari_daily_counts d
    WHERE d.race_date >= p_from AND d.race_date < p_to
      AND NOT EXISTS (SELECT 1 FROM fresh f
                      WHERE f.race_date = d.race_date AND f.venue_code = d.venue_code AND f.boat = d.boat)
    RETURNING 1
  ),
  up AS (
    INSERT INTO public.waku_nari_daily_counts AS t (race_date, venue_code, boat, entries, same)
    SELECT race_date, venue_code, boat, entries, same FROM fresh
    ON CONFLICT (race_date, venue_code, boat) DO UPDATE
      SET entries = EXCLUDED.entries, same = EXCLUDED.same, updated_at = now()
      WHERE (t.entries, t.same) IS DISTINCT FROM (EXCLUDED.entries, EXCLUDED.same)
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM up), (SELECT count(*) FROM gone) INTO v_waku_written, v_waku_deleted;

  -- runs: 数えた走の数。cron は「窓に着順の付いたレースがあるのに runs = 0」を失敗にする
  -- （AGENTS「0件の書き込みを成功にしない」、審査2 P2-4）。written・deleted は変わった行だけなので、2回目の実行では 0 が普通
  RETURN jsonb_build_object('runs', v_runs,
    'course', jsonb_build_object('written', v_course_written, 'deleted', v_course_deleted),
    'waku', jsonb_build_object('written', v_waku_written, 'deleted', v_waku_deleted));
END;
$$;
REVOKE ALL ON FUNCTION public.compute_course_daily_counts(DATE, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compute_course_daily_counts(DATE, DATE) TO service_role;

CREATE OR REPLACE FUNCTION public.get_course_rate_baseline(p_race_date DATE)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_from DATE;
  v_to DATE;
  v_national JSONB;
BEGIN
  IF p_race_date IS NULL THEN
    RAISE EXCEPTION 'get_course_rate_baseline: p_race_date が null';
  END IF;
  -- 選手の行の窓（今日−730日、src/pure/racerHistoryWindow.js）と同じ長さ。レースの日は含まない（199 と同じ。選手の側は同じ日の前のレースを含む、差は1日分）
  WITH sums AS (
    SELECT c.course,
           COALESCE(SUM(d.entries), 0)::BIGINT AS e, COALESCE(SUM(d.wins), 0)::BIGINT AS w,
           COALESCE(SUM(d.top2), 0)::BIGINT AS t2, COALESCE(SUM(d.top3), 0)::BIGINT AS t3
    FROM generate_series(1, 6) AS c(course)
    LEFT JOIN public.course_daily_counts d
      ON d.course = c.course AND d.race_date >= p_race_date - 730 AND d.race_date < p_race_date
    GROUP BY c.course
  )
  SELECT jsonb_object_agg(course::TEXT, jsonb_build_object(
    'entries', e, 'wins', w, 'top2', t2, 'top3', t3,
    'winRate',  CASE WHEN e > 0 THEN ROUND(w  * 100.0 / e, 4) END,
    'top2Rate', CASE WHEN e > 0 THEN ROUND(t2 * 100.0 / e, 4) END,
    'top3Rate', CASE WHEN e > 0 THEN ROUND(t3 * 100.0 / e, 4) END))
  INTO v_national FROM sums;
  -- from・to は数えた日の最初と最後（窓の端ではなく、実際にあった日。2025-12-02 より前は無い）。札の期間に出す
  SELECT MIN(race_date), MAX(race_date) INTO v_from, v_to
  FROM public.course_daily_counts WHERE race_date >= p_race_date - 730 AND race_date < p_race_date;
  RETURN jsonb_build_object('from', v_from, 'to', v_to, 'national', v_national);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_waku_nari_baseline(p_race_date DATE, p_venue_code SMALLINT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_by_boat JSONB;
  v_all JSONB;
  v_from DATE;
  v_to DATE;
BEGIN
  IF p_race_date IS NULL THEN
    RAISE EXCEPTION 'get_waku_nari_baseline: p_race_date が null';
  END IF;
  IF p_venue_code IS NOT NULL AND (p_venue_code < 1 OR p_venue_code > 24) THEN
    RAISE EXCEPTION 'get_waku_nari_baseline: 会場が 1〜24 でない（%）', p_venue_code;
  END IF;
  WITH per_boat AS (
    SELECT b.boat,
           COALESCE(SUM(d.entries), 0)::BIGINT AS e,
           COALESCE(SUM(d.same), 0)::BIGINT AS s
    FROM generate_series(1, 6) AS b(boat)
    LEFT JOIN public.waku_nari_daily_counts d
      ON d.boat = b.boat
     AND d.race_date >= p_race_date - 730 AND d.race_date < p_race_date
     AND (p_venue_code IS NULL OR d.venue_code = p_venue_code)
    GROUP BY b.boat
  )
  SELECT
    jsonb_object_agg(boat::TEXT, jsonb_build_object('entries', e, 'same', s,
      'rate', CASE WHEN e > 0 THEN ROUND(s * 100.0 / e, 4) END)),
    jsonb_build_object('entries', SUM(e), 'same', SUM(s),
      'rate', CASE WHEN SUM(e) > 0 THEN ROUND(SUM(s) * 100.0 / SUM(e), 4) END)
  INTO v_by_boat, v_all
  FROM per_boat;
  SELECT MIN(race_date), MAX(race_date) INTO v_from, v_to
  FROM public.waku_nari_daily_counts
  WHERE race_date >= p_race_date - 730 AND race_date < p_race_date
    AND (p_venue_code IS NULL OR venue_code = p_venue_code);
  RETURN jsonb_build_object('from', v_from, 'to', v_to, 'venueCode', p_venue_code, 'byBoat', v_by_boat, 'all', v_all);
END;
$$;

REVOKE ALL ON FUNCTION public.get_course_rate_baseline(DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_course_rate_baseline(DATE) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_waku_nari_baseline(DATE, SMALLINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_waku_nari_baseline(DATE, SMALLINT) TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.compute_course_daily_counts(DATE, DATE) IS
  '日×会場×コース・枠番の数を [p_from, p_to)（1〜62日）で数え直す（変わった行だけ書き、窓の中で消えたキーを消す）。service_role だけ。戻り値 {runs, course:{written,deleted}, waku:{written,deleted}}';
COMMENT ON FUNCTION public.get_course_rate_baseline(DATE) IS
  '全国のコース別の1着・2連・3連（当社データ、窓 [p_race_date−730日, p_race_date)）。日ごとの数の表の足し算';
COMMENT ON FUNCTION public.get_waku_nari_baseline(DATE, SMALLINT) IS
  '枠番ごとと全体の枠なり進入率（当社データ、窓 [p_race_date−730日, p_race_date)、会場は任意）。日ごとの数の表の足し算';

COMMIT;
