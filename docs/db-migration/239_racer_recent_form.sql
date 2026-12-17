-- 239: 選手の直近30走の2連対率ランキングの元の表 racer_recent_form と、書き手の関数 compute_racer_recent_form
-- 経緯: AGENTS.md の安全の3「作り手はマイグレーションを作らない」の例外。オーナーが 2026-12-18 に窓口の会話で直接、作り手が作ってよいと承認（窓口の報告）。
-- 設計: docs/design/racer-recent-form/db-draft.md（審査 system-architect 2026-12-17、#5109）
-- 変更: 表1つ（RLS: anon・authenticated は SELECT だけ、書くのは service_role だけ）と関数1つを足すだけ。既存の表・関数は変えない。冪等。
--   関数は run_facts・race_facts を読む（race_id の範囲で絞る）。呼ぶのは service_role だけ。書き手の job・cron は別の PR（mode は off → shadow → live、live はオーナー）。
-- 当てる時: いつでも（足すだけで、読み手・書き手はまだ無い）。
-- 確かめ: scripts/maintenance/verify-racer-recent-form-migration.js（2回流して落ちない・窓の数え方・欠場／結果なし／不成立を数えない・権限）。
--   適用の後、一番人の多い帯 4400〜4499 で所要を測る: SELECT count(*) FROM public.compute_racer_recent_form(4400, 4499, current_date - 560, current_date - 1, 30, 365);（4秒＝目安、根拠なし。超えたら db-draft の「所要の測り」の手順）
-- 戻し: 書き手の job を先に外す（無ければ不要）。BEGIN; SET LOCAL lock_timeout = '10s'; DROP FUNCTION IF EXISTS public.compute_racer_recent_form(integer, integer, date, date, integer, integer); DROP TABLE IF EXISTS public.racer_recent_form; COMMIT;

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.racer_recent_form (
  racer_id        integer      PRIMARY KEY,
  racer_class     text,
  recent_runs     smallint     NOT NULL CHECK (recent_runs > 0),
  recent_top2     smallint     NOT NULL,
  recent_course1  smallint     NOT NULL,
  recent_start    date         NOT NULL,
  recent_end      date         NOT NULL,
  prev_runs       smallint     NOT NULL,
  prev_top2       smallint     NOT NULL,
  first_run_date  date         NOT NULL,
  window_size     smallint     NOT NULL,
  prev_days       smallint     NOT NULL,
  rule_version    smallint     NOT NULL,
  last_updated    date         NOT NULL,
  computed_at     timestamptz  NOT NULL DEFAULT now(),
  CHECK (recent_end >= recent_start AND recent_start >= first_run_date),
  CHECK (recent_top2 <= recent_runs AND recent_course1 <= recent_runs AND prev_top2 <= prev_runs)
);
COMMENT ON TABLE public.racer_recent_form IS
  '選手ごとの直近 window_size 走の2連対の件数と、その前 prev_days 日の件数（1選手1行）。率は持たない（src/pure が出す）。その日のレースが窓に入るので事前の判定には使わない（docs/design/racer-recent-form/db-draft.md）';
ALTER TABLE public.racer_recent_form ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS racer_recent_form_read ON public.racer_recent_form;
CREATE POLICY racer_recent_form_read ON public.racer_recent_form FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.racer_recent_form FROM anon;
REVOKE ALL ON public.racer_recent_form FROM authenticated;
GRANT SELECT ON public.racer_recent_form TO anon;
GRANT SELECT ON public.racer_recent_form TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.racer_recent_form TO service_role;

CREATE OR REPLACE FUNCTION public.compute_racer_recent_form(p_racer_from integer, p_racer_to integer, p_since date, p_until date, p_window integer, p_prev_days integer)
RETURNS TABLE (
  racer_id integer, racer_class text, recent_runs bigint, recent_top2 bigint, recent_course1 bigint,
  recent_start date, recent_end date, prev_runs bigint, prev_top2 bigint, first_run_date date
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH mine AS (
    SELECT f.racer_id, f.racer_class, f.race_date, f.course, f.finish_rank,
           row_number() OVER (PARTITION BY f.racer_id ORDER BY f.race_id DESC) AS k
      FROM run_facts f
      JOIN race_facts rf ON rf.race_id = f.race_id
     WHERE f.racer_id BETWEEN p_racer_from AND p_racer_to
       AND f.race_id >= to_char(p_since, 'YYYY-MM-DD')
       AND f.race_id < to_char(p_until + 1, 'YYYY-MM-DD')
       AND rf.has_result
       AND rf.race_status IS DISTINCT FROM 'no_race'
       AND coalesce(f.finish_mark, '') <> '欠'
  ), rec AS (
    SELECT racer_id,
           (array_agg(racer_class ORDER BY k))[1] AS racer_class,
           count(*) AS runs,
           count(*) FILTER (WHERE finish_rank <= 2) AS top2,
           count(*) FILTER (WHERE course = 1) AS c1,
           min(race_date) AS s, max(race_date) AS e
      FROM mine WHERE k <= p_window GROUP BY racer_id
  ), prv AS (
    SELECT m.racer_id, count(*) AS runs, count(*) FILTER (WHERE m.finish_rank <= 2) AS top2
      FROM mine m JOIN rec r ON r.racer_id = m.racer_id
     WHERE m.k > p_window AND m.race_date > r.s - p_prev_days
     GROUP BY m.racer_id
  )
  SELECT r.racer_id, r.racer_class, r.runs, r.top2, r.c1, r.s, r.e,
         coalesce(p.runs, 0), coalesce(p.top2, 0),
         (SELECT left(min(g.race_id), 10)::date FROM run_facts g WHERE g.racer_id = r.racer_id)
    FROM rec r LEFT JOIN prv p ON p.racer_id = r.racer_id
$$;
REVOKE ALL ON FUNCTION public.compute_racer_recent_form(integer, integer, date, date, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_racer_recent_form(integer, integer, date, date, integer, integer) FROM anon;
REVOKE ALL ON FUNCTION public.compute_racer_recent_form(integer, integer, date, date, integer, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.compute_racer_recent_form(integer, integer, date, date, integer, integer) TO service_role;

COMMIT;
