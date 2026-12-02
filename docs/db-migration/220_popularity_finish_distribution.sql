-- 220: 全国の人気×枠番ごとの着順の数（popularity_finish_distribution）と集計の RPC（BOA-1745）
-- 案と審査: docs/design/popularity-finish/db-draft.md（system-architect 2026-12-01・12-02、data-scientist 2026-12-01）。窓口が SQL を写した
-- 使い道の線: docs/adr/0115-popularity-finish-shown-only-after-window.md（窓の全体で数えるので、レース詳細では race_date > window_end のレースにだけ出す）
-- 適用前の計測: 1か月分（2026-10、4,732レース）の集計の SELECT が 1,762ms（2026-12-02 窓口が本番の読み取りで EXPLAIN ANALYZE。大半は race_odds_final の Seq Scan の読み込み）
-- 確かめ: scripts/maintenance/verify-popularity-finish-distribution.js（このファイルを PGlite に流す）
-- 戻し: BEGIN; SET LOCAL lock_timeout='10s'; DROP FUNCTION IF EXISTS public.compute_popularity_finish_distribution(date, date); DROP TABLE IF EXISTS public.popularity_finish_distribution; COMMIT;
--       （表は集計で作り直せるので失うデータは無い。先に画面の PR を戻し、書き手の mode を off にする）

BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.popularity_finish_distribution (
  scope         text        NOT NULL CHECK (scope = 'national'),
  popularity    smallint    NOT NULL CHECK (popularity BETWEEN 1 AND 6),   -- 締切時の単勝の人気。同じオッズの艇は、またがる順位に等分して数える
  boat_number   smallint    NOT NULL CHECK (boat_number BETWEEN 1 AND 6),  -- 枠番（艇番）
  boats         numeric(12,3) NOT NULL CHECK (boats >= 0),        -- 等分で小数になる
  first_count   numeric(12,3) NOT NULL CHECK (first_count >= 0),
  second_count  numeric(12,3) NOT NULL CHECK (second_count >= 0),
  third_count   numeric(12,3) NOT NULL CHECK (third_count >= 0),
  excluded_races jsonb      NOT NULL,                              -- 除いたレースの数を理由ごとに（欠場・票0・取り逃し）
  races         integer     NOT NULL CHECK (races > 0),
  window_start  date        NOT NULL,
  window_end    date        NOT NULL,
  window_days   integer     NOT NULL,
  rule_version  smallint    NOT NULL,
  last_updated  date        NOT NULL,
  computed_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, popularity, boat_number),
  CHECK (first_count + second_count + third_count <= boats),
  CHECK (window_end >= window_start)
);
COMMENT ON TABLE public.popularity_finish_distribution IS
  '締切時の単勝の人気×枠番ごとの着順の数（全国）。窓の全体で数えるので後の結果を含む。レース詳細では race_date > window_end のレースにだけ出す。率は持たない';

ALTER TABLE public.popularity_finish_distribution ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS popularity_finish_distribution_read ON public.popularity_finish_distribution;
CREATE POLICY popularity_finish_distribution_read ON public.popularity_finish_distribution
  FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT ON public.popularity_finish_distribution TO anon;
GRANT SELECT ON public.popularity_finish_distribution TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.popularity_finish_distribution TO service_role;

-- 窓 [p_from, p_to]（race_id の日付）。6艇の単勝がそろい（キー1〜6・全て>0）、不成立でなく結果のあるレース。
-- 着外: refund_boats の艇、または finish_mark が空でなく 1〜6 以外の艇（210 と同じ）
CREATE OR REPLACE FUNCTION public.compute_popularity_finish_distribution(p_from date, p_to date)
RETURNS TABLE (popularity smallint, boat_number smallint, boats numeric,
               first_count numeric, second_count numeric, third_count numeric,
               races bigint, excluded jsonb, first_date text, last_date text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  WITH res AS (  -- 結果のある、不成立でないレース
    SELECT rr.race_id, rr.rank1, rr.rank2, rr.rank3,
           COALESCE(rr.refund_boats, '{}'::smallint[]) AS refund
      FROM race_results rr
     WHERE rr.race_id >= to_char(p_from, 'YYYY-MM-DD')
       AND rr.race_id <  to_char(p_to + 1, 'YYYY-MM-DD')
       AND rr.rank1 IS NOT NULL
       AND rr.race_status IS DISTINCT FROM 'no_race'
  ), r AS (
    SELECT res.*, o.win_all FROM res LEFT JOIN race_odds_final o ON o.race_id = res.race_id
  ), odds AS (  -- object でない win_all は空にして jsonb_each の失敗を避ける
    SELECT r.race_id, kv.key::smallint AS b, kv.value::numeric AS odds
      FROM r, jsonb_each(CASE WHEN jsonb_typeof(r.win_all) = 'object' THEN r.win_all ELSE '{}'::jsonb END) kv
     WHERE kv.key ~ '^[1-6]$' AND jsonb_typeof(kv.value) = 'number'
  ), per AS (
    SELECT race_id, count(DISTINCT b) AS n, min(odds) AS mn FROM odds GROUP BY race_id
  ), full6 AS (
    SELECT race_id FROM per WHERE n = 6 AND mn > 0
  ), ex AS (  -- 除いたレースの数を理由ごとに（取り逃し・6艇そろわない・票0）
    SELECT jsonb_build_object(
             'no_odds',   count(*) FILTER (WHERE p.race_id IS NULL),
             'not_six',   count(*) FILTER (WHERE p.n < 6),
             'zero_odds', count(*) FILTER (WHERE p.n = 6 AND p.mn <= 0)) AS j
      FROM r LEFT JOIN per p ON p.race_id = r.race_id
  ), x AS (
    SELECT k.race_id, k.b,
           rank() OVER (PARTITION BY k.race_id ORDER BY k.odds)::smallint AS lo,
           count(*) OVER (PARTITION BY k.race_id, k.odds)::smallint AS ties,
           (k.b = ANY(r.refund)
             OR (st.finish_mark IS NOT NULL AND st.finish_mark <> '' AND st.finish_mark !~ '^[1-6]$')) AS unranked,
           r.rank1, r.rank2, r.rank3
      FROM odds k
      JOIN full6 f ON f.race_id = k.race_id
      JOIN r ON r.race_id = k.race_id
      LEFT JOIN race_start_timings st ON st.race_id = k.race_id AND st.boat_number = k.b
  ), w AS (  -- 同じオッズの艇は、またがる順位（lo〜lo+ties−1）に 1/ties ずつ数える
    SELECT x.*, g.pop::smallint AS pop, 1.0 / x.ties AS wt
      FROM x, generate_series(x.lo, x.lo + x.ties - 1) g(pop)
  )
  SELECT pop, b, sum(wt),
         COALESCE(sum(wt) FILTER (WHERE NOT unranked AND rank1 = b), 0),
         COALESCE(sum(wt) FILTER (WHERE NOT unranked AND rank2 = b), 0),
         COALESCE(sum(wt) FILTER (WHERE NOT unranked AND rank3 = b), 0),
         (SELECT count(*) FROM full6)::bigint,
         (SELECT j FROM ex),
         min(min(left(race_id, 10))) OVER (),
         max(max(left(race_id, 10))) OVER ()
    FROM w
   GROUP BY pop, b
$$;
REVOKE ALL ON FUNCTION public.compute_popularity_finish_distribution(date, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_popularity_finish_distribution(date, date) FROM anon;
REVOKE ALL ON FUNCTION public.compute_popularity_finish_distribution(date, date) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.compute_popularity_finish_distribution(date, date) TO service_role;
COMMIT;
