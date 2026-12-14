-- 235: スタートの速さランキング（選手どうしの ST の順位表）の元の表 racer_st_ranking と、書き手の関数 compute_racer_st_ranking（設計: docs/design/racer-st-ranking/db-draft.md・approved.md。ADR-0113 の追記）。
-- 経緯: AGENTS.md の安全の3「作り手はマイグレーションを作らない」の例外。オーナーが 2026-12-13 に窓口の会話で直接「マイグレーションの PR を作って」と頼んだ。適用はオーナーの db-apply。
-- 変更: 表1つと関数1つを足すだけ。既存の表・関数は変えない。冪等（IF NOT EXISTS・CREATE OR REPLACE。ポリシーは DROP POLICY IF EXISTS の後に作る）。
--   書き手の job と cron の入口は #4734 でマージ済み（scripts/lib/racerStRankingJob.js・api/cron/racer-st-ranking.js）。vercel.json の crons の行は別の PR。
-- 権限: 表は anon・authenticated が SELECT だけ、書くのは service_role だけ。関数は service_role だけが EXECUTE（run_facts の RLS は service_role の BYPASSRLS で通る）。
-- 所要の測り: 関数として呼んだときの所要（一般の計画）を、一番人の多い帯 4400〜4499 で測る。適用の後、crons の行を足す前に SQL エディタで
--   SELECT count(*) FROM public.compute_racer_st_ranking(4400, 4499, current_date - 365, current_date - 1, 90); が実物の経路（cron の行が無く mode が off の間は誰も呼ばない）。
--   4秒（8秒の打ち切りの半分、目安・根拠なし）を超えたら plpgsql の RETURN QUERY EXECUTE … USING に替える。
-- 戻し: live の後は先に vercel.json の crons の行を外す（外さないと job が毎朝 42P01 で落ちる）。そのうえで BEGIN; DROP FUNCTION IF EXISTS public.compute_racer_st_ranking(integer, integer, date, date, integer); DROP TABLE IF EXISTS public.racer_st_ranking; COMMIT;

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.racer_st_ranking (
  racer_id      integer      PRIMARY KEY,
  racer_class   text,
  window_runs   smallint     NOT NULL CHECK (window_runs > 0),
  ranked_runs   smallint     NOT NULL,
  top_count     smallint     NOT NULL,
  rank_sum      integer      NOT NULL,
  st_sum        numeric(9,2) NOT NULL,
  st_sumsq      numeric(10,4) NOT NULL,
  rel_sum       numeric(10,4) NOT NULL,
  rel_sumsq     numeric(11,6) NOT NULL,
  rel_runs      smallint     NOT NULL,
  course1_runs  smallint     NOT NULL,
  window_start  date         NOT NULL,
  window_end    date         NOT NULL,
  window_size   smallint     NOT NULL,
  rule_version  smallint     NOT NULL,
  last_updated  date         NOT NULL,
  computed_at   timestamptz  NOT NULL DEFAULT now(),  -- 行を最初に作った時刻（更新では変わらない）
  CHECK (window_end >= window_start),
  CHECK (ranked_runs <= window_runs AND top_count <= ranked_runs AND rel_runs <= ranked_runs AND course1_runs <= ranked_runs)
);

COMMENT ON TABLE public.racer_st_ranking IS
  '選手どうしの ST の順位表。1選手1行で、欠場を除いた直近 window_size 走のトップST・ST順位・ST・相手との差の件数と合計（率は持たない、src/pure/racerStRanking.js が出す）。その日のレースが窓に入るので、レース詳細・予想の事前の判定には使わない（docs/design/racer-st-ranking/db-draft.md）';

ALTER TABLE public.racer_st_ranking ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS racer_st_ranking_read ON public.racer_st_ranking;
CREATE POLICY racer_st_ranking_read ON public.racer_st_ranking
  FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.racer_st_ranking FROM anon;
REVOKE ALL ON public.racer_st_ranking FROM authenticated;
GRANT SELECT ON public.racer_st_ranking TO anon;
GRANT SELECT ON public.racer_st_ranking TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.racer_st_ranking TO service_role;

-- 登録番号 [p_racer_from, p_racer_to] の選手の、[p_since, p_until] の走のうち、結果のある（has_result）不成立でない（race_status<>'no_race'）
-- レースで、欠場を除いた新しい順の p_window 走（選手ページの isUsableRaceResult と同じ母数）。日付は race_id の文字で絞る（索引 (racer_id, race_id) の2列目が効く）。
-- 順位は src/pure/racerStartMetrics.js の raceStStanding と同じ: ST 0 以上 1 未満・F でない・着欄が F/L/欠でない艇だけを rank()
CREATE OR REPLACE FUNCTION public.compute_racer_st_ranking(p_racer_from integer, p_racer_to integer, p_since date, p_until date, p_window integer)
RETURNS TABLE (
  racer_id integer, racer_class text, window_runs bigint, ranked_runs bigint, top_count bigint, rank_sum bigint,
  st_sum numeric, st_sumsq numeric, rel_sum numeric, rel_sumsq numeric, rel_runs bigint, course1_runs bigint, window_start date, window_end date
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH mine AS (
    SELECT f.race_id, f.racer_id, f.racer_class, f.race_date, f.course,
           row_number() OVER (PARTITION BY f.racer_id ORDER BY f.race_id DESC) AS k
      FROM run_facts f
      JOIN race_facts rf ON rf.race_id = f.race_id
     WHERE f.racer_id BETWEEN p_racer_from AND p_racer_to
       AND f.race_id >= to_char(p_since, 'YYYY-MM-DD')
       AND f.race_id < to_char(p_until + 1, 'YYYY-MM-DD')
       AND rf.has_result
       AND rf.race_status IS DISTINCT FROM 'no_race'
       AND coalesce(f.finish_mark, '') <> '欠'
  ), win AS (
    SELECT * FROM mine WHERE k <= p_window
  ), fld AS (
    SELECT g.race_id, g.racer_id, g.start_timing AS st,
           rank() OVER (PARTITION BY g.race_id ORDER BY g.start_timing) AS r,
           count(*) OVER (PARTITION BY g.race_id) AS n,
           sum(g.start_timing) OVER (PARTITION BY g.race_id) AS s
      FROM run_facts g
     WHERE g.race_id IN (SELECT race_id FROM win)
       AND g.start_timing >= 0 AND g.start_timing < 1
       AND coalesce(g.is_flying, false) = false
       AND coalesce(g.finish_mark, '') NOT IN ('F', 'L', '欠')
  )
  SELECT w.racer_id,
         (array_agg(w.racer_class ORDER BY w.k))[1] AS racer_class,
         count(*) AS window_runs,
         count(fl.st) AS ranked_runs,
         count(*) FILTER (WHERE fl.r = 1) AS top_count,
         coalesce(sum(fl.r), 0) AS rank_sum,
         round(coalesce(sum(fl.st), 0), 2) AS st_sum,
         round(coalesce(sum(fl.st * fl.st), 0), 4) AS st_sumsq,
         round(coalesce(sum((fl.s - fl.st) / (fl.n - 1) - fl.st) FILTER (WHERE fl.n >= 2), 0), 4) AS rel_sum,
         round(coalesce(sum(((fl.s - fl.st) / (fl.n - 1) - fl.st) ^ 2) FILTER (WHERE fl.n >= 2), 0), 6) AS rel_sumsq,
         count(*) FILTER (WHERE fl.n >= 2) AS rel_runs,
         count(*) FILTER (WHERE fl.st IS NOT NULL AND w.course = 1) AS course1_runs,
         min(w.race_date) AS window_start, max(w.race_date) AS window_end
    FROM win w
    LEFT JOIN fld fl ON fl.race_id = w.race_id AND fl.racer_id = w.racer_id
   GROUP BY w.racer_id
$$;

COMMENT ON FUNCTION public.compute_racer_st_ranking(integer, integer, date, date, integer) IS
  '選手どうしの ST の順位表の件数を、登録番号の帯ごとに数える。書き手（Vercel Cron、service_role）が帯100ずつ呼んで racer_st_ranking に upsert する';

REVOKE ALL ON FUNCTION public.compute_racer_st_ranking(integer, integer, date, date, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_racer_st_ranking(integer, integer, date, date, integer) FROM anon;
REVOKE ALL ON FUNCTION public.compute_racer_st_ranking(integer, integer, date, date, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.compute_racer_st_ranking(integer, integer, date, date, integer) TO service_role;

COMMIT;
