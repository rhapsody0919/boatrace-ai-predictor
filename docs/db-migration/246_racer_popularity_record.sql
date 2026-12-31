-- 246: 「人気と実際の勝ち数」（出走表・選手ページ）の表2つと、読みの RPC を足す
--
-- 背景: 締切時の3連単オッズから、選手ごとの1着・3着内の「実際」と「人気どおりなら」の数を出す。レースを開くたびに
--   オッズを読み直せないので、選手×日の数を毎日作って置く。設計: docs/design/racer-popularity-record/design.md
--
-- 変更: 表 racer_popularity_daily（選手×日）・racer_popularity_days（数え終えた日）と、RPC get_racer_popularity_record。
--   今ある表・関数は変えない。2つの表は空で作る（行は適用の後に専用の Cron が書く）
--
-- 適用前の確認（読み取り。claude_ro）:
--   SELECT to_regclass('public.racer_popularity_daily'), to_regclass('public.racer_popularity_days'),
--          to_regprocedure('public.get_racer_popularity_record(integer[],date,integer)');  -> NULL, NULL, NULL
--
-- 適用後の確認（読み取りのみ）:
--   SELECT count(*) FROM racer_popularity_days;  -> 0
--   SELECT has_table_privilege('anon', 'public.racer_popularity_daily', 'select'),
--          has_table_privilege('anon', 'public.racer_popularity_daily', 'insert'),
--          has_table_privilege('anon', 'public.racer_popularity_days', 'insert'),
--          has_function_privilege('anon', 'public.get_racer_popularity_record(integer[],date,integer)', 'execute');  -> true, false, false, true
--
-- 戻し（書き手と画面を出した後は、戻した版が本番に出て、scrape_job_state の racer_popularity_record を off にした後に当てる。
--   表は元のデータから数え直せる）:
--   DROP FUNCTION IF EXISTS public.get_racer_popularity_record(integer[], date, integer);
--   DROP TABLE IF EXISTS public.racer_popularity_daily, public.racer_popularity_days;
--
-- 検証: scripts/maintenance/verify-racer-popularity-migration.js（PGlite、本番には接続しない）

SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '60s';

-- 選手×日の数。結果の出た日だけを足すので、レースの日より前の行を足せば、後の結果が混ざらない
CREATE TABLE IF NOT EXISTS public.racer_popularity_daily (
  racer_id  integer      NOT NULL,
  race_date date         NOT NULL,
  runs      smallint     NOT NULL CHECK (runs >= 0),   -- 数え直しで走が無くなった行は 0 で上書きする（削除しない）
  wins      smallint     NOT NULL CHECK (wins >= 0 AND wins <= runs),
  top3      smallint     NOT NULL CHECK (top3 >= wins AND top3 <= runs),
  win_exp   numeric(7,4) NOT NULL CHECK (win_exp >= 0),
  top3_exp  numeric(7,4) NOT NULL CHECK (top3_exp >= 0),
  PRIMARY KEY (racer_id, race_date) INCLUDE (runs, wins, top3, win_exp, top3_exp)
);
CREATE INDEX IF NOT EXISTS racer_popularity_daily_date ON public.racer_popularity_daily (race_date);

-- 数え終えた日。画面の期間の表示はこの表から出す（数え終えていない期間を名乗らない）
CREATE TABLE IF NOT EXISTS public.racer_popularity_days (
  race_date    date        PRIMARY KEY,
  races        smallint    NOT NULL CHECK (races >= 0),  -- 数えたレース。開催の無い日・全中止の日は 0
  excluded     jsonb       NOT NULL,                     -- 数えなかったレースの数を理由ごとに
  rule_version smallint    NOT NULL,
  computed_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.racer_popularity_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.racer_popularity_days  ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS racer_popularity_daily_read ON public.racer_popularity_daily;
CREATE POLICY racer_popularity_daily_read ON public.racer_popularity_daily FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS racer_popularity_days_read ON public.racer_popularity_days;
CREATE POLICY racer_popularity_days_read ON public.racer_popularity_days FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.racer_popularity_daily FROM anon, authenticated;
REVOKE ALL ON public.racer_popularity_days FROM anon, authenticated;
GRANT SELECT ON public.racer_popularity_daily TO anon, authenticated;
GRANT SELECT ON public.racer_popularity_days TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.racer_popularity_daily TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.racer_popularity_days TO service_role;

-- p_before の前日まで（直近 p_days 日、上限365）を選手ごとに足す。選手は渡した全員（重複と NULL を除いて上限12）を返し、走が無ければ runs = 0。
-- 数え終えた日が無い・窓の中の数え終えた日に抜けがあるときは、period_start・period_end は NULL
CREATE OR REPLACE FUNCTION public.get_racer_popularity_record(p_racer_ids integer[], p_before date, p_days integer DEFAULT 365)
RETURNS TABLE (racer_id integer, runs integer, wins integer, win_exp numeric, top3 integer, top3_exp numeric,
               period_start date, period_end date)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp
AS $$
  WITH cov AS (
    SELECT CASE WHEN count(*) = max(d.race_date) - min(d.race_date) + 1 THEN min(d.race_date) END AS s,
           CASE WHEN count(*) = max(d.race_date) - min(d.race_date) + 1 THEN max(d.race_date) END AS e
      FROM racer_popularity_days d
     WHERE d.race_date < p_before AND d.race_date >= p_before - LEAST(GREATEST(COALESCE(p_days, 365), 1), 365)
  )
  SELECT i.id, COALESCE(sum(t.runs), 0)::int, COALESCE(sum(t.wins), 0)::int, COALESCE(sum(t.win_exp), 0),
         COALESCE(sum(t.top3), 0)::int, COALESCE(sum(t.top3_exp), 0), cov.s, cov.e
    FROM (SELECT DISTINCT u.id FROM unnest(p_racer_ids) AS u(id) WHERE u.id IS NOT NULL ORDER BY u.id LIMIT 12) AS i
    CROSS JOIN cov
    LEFT JOIN racer_popularity_daily t ON t.racer_id = i.id AND t.race_date BETWEEN cov.s AND cov.e
   GROUP BY i.id, cov.s, cov.e
$$;
REVOKE ALL ON FUNCTION public.get_racer_popularity_record(integer[], date, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_racer_popularity_record(integer[], date, integer) TO anon, authenticated, service_role;
