# 未審査の案。適用の根拠にしない

5号艇・6号艇アラートと新人の一覧の表と RPC の案（[plan.md](plan.md) §2・§4）。マイグレーションは作り手が作らない（AGENTS.md の安全の3）。人がマイグレーションの PR にし、番号は PR を作るときに origin/master の最大＋1。権限とポリシーの型は `docs/db-migration/226_slit_course_daily.sql` に合わせた（076 の後は GRANT しないと anon が読めない）。

## SQL の案

```sql
SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.outer_alert_predictions (
  race_id        text        PRIMARY KEY,
  race_date      date        NOT NULL,
  racer_ids      integer[]   NOT NULL CHECK (cardinality(racer_ids) = 6),
  p_win          real[]      NOT NULL CHECK (cardinality(p_win) = 6),
  p_top3         real[]      NOT NULL CHECK (cardinality(p_top3) = 6),
  p_top3_rookie  real[]      NOT NULL CHECK (cardinality(p_top3_rookie) = 6),  -- 新人でない艇は NULL の要素
  is_female_race boolean     NOT NULL,
  alert5_band    smallint    CHECK (alert5_band BETWEEN 0 AND 2),
  alert6_band    smallint    CHECK (alert6_band BETWEEN 0 AND 2),
  model_version  text        NOT NULL,
  generated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (left(race_id, 10) = to_char(race_date, 'YYYY-MM-DD')),
  -- 新人の艇はアラートを出さない（plan §3）
  CHECK (alert5_band IS NULL OR p_top3_rookie[5] IS NULL),
  CHECK (alert6_band IS NULL OR p_top3_rookie[6] IS NULL)
);
CREATE INDEX IF NOT EXISTS outer_alert_predictions_date_idx ON public.outer_alert_predictions (race_date);

CREATE TABLE IF NOT EXISTS public.outer_alert_daily (
  race_date           date        PRIMARY KEY,
  boats               jsonb       NOT NULL,  -- {"5":{"all_n":…,"all_top3":…,"alert_n":…,"alert_top3":…},"6":{…}}（返還・欠場のレースを除く）
  rookie_monthly_avg  jsonb       NOT NULL,  -- [{"m":"2026-11","n":…,"top3":…}, …] 新人全体
  generated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rookie_daily (
  race_date       date        NOT NULL,
  racer_id        integer     NOT NULL,
  first_run_date  date        NOT NULL,  -- run_facts での初出の日（公式のデビュー日ではない）
  runs_before     integer     NOT NULL,
  monthly_top3    jsonb       NOT NULL,  -- [{"m":"2026-11","n":31,"top3":7}, …]
  race_ids        text[]      NOT NULL,
  generated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (race_date, racer_id)
);

CREATE TABLE IF NOT EXISTS public.rookie_milestones (
  racer_id          integer     NOT NULL,
  kind              text        NOT NULL CHECK (kind IN ('first_win', 'first_final', 'first_top3')),
  achieved_on       date        NOT NULL,
  race_id           text        NOT NULL,
  days_since_debut  integer     NOT NULL,
  run_no            integer     NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (racer_id, kind)
);
CREATE INDEX IF NOT EXISTS rookie_milestones_achieved_idx ON public.rookie_milestones (achieved_on);

ALTER TABLE public.outer_alert_predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outer_alert_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rookie_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rookie_milestones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS outer_alert_predictions_read ON public.outer_alert_predictions;
CREATE POLICY outer_alert_predictions_read ON public.outer_alert_predictions FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS outer_alert_daily_read ON public.outer_alert_daily;
CREATE POLICY outer_alert_daily_read ON public.outer_alert_daily FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS rookie_daily_read ON public.rookie_daily;
CREATE POLICY rookie_daily_read ON public.rookie_daily FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS rookie_milestones_read ON public.rookie_milestones;
CREATE POLICY rookie_milestones_read ON public.rookie_milestones FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.outer_alert_predictions, public.outer_alert_daily, public.rookie_daily, public.rookie_milestones FROM anon, authenticated;
GRANT SELECT ON public.outer_alert_predictions, public.outer_alert_daily, public.rookie_daily, public.rookie_milestones TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.outer_alert_predictions, public.outer_alert_daily, public.rookie_daily, public.rookie_milestones TO service_role;

-- 朝のジョブの集計（PostgREST では GROUP BY を流せない）。has_result のレースだけ（研究の fetch.js と同じ母集団）
CREATE OR REPLACE FUNCTION public.outer_alert_racer_history(p_racer_ids integer[], p_month_from date, p_before date)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = public
AS $$
  WITH runs AS (
    SELECT r.racer_id, r.race_date, r.race_id, r.boat_number, r.course, r.finish_rank, f.field_gender, f.race_number,
      r.is_flying, r.is_late_start, r.start_timing, f.venue_code
    FROM run_facts r JOIN race_facts f USING (race_id)
    WHERE r.racer_id = ANY (p_racer_ids) AND r.race_date < p_before AND f.has_result
  )
  SELECT jsonb_build_object(
    'first', (SELECT jsonb_object_agg(racer_id, jsonb_build_object('run', d0, 'female', df)) FROM (
      SELECT racer_id, min(race_date) d0, min(race_date) FILTER (WHERE field_gender = 'female') df FROM runs GROUP BY 1) a),
    'monthly', (SELECT coalesce(jsonb_agg(m), '[]') FROM (
      SELECT racer_id AS r, to_char(race_date, 'YYYY-MM') AS m,
        count(*) FILTER (WHERE boat_number >= 4 AND course IS NOT NULL) AS out_n,
        count(*) FILTER (WHERE boat_number >= 4 AND course BETWEEN 1 AND 3) AS out_in,
        count(finish_rank) AS fin_n,
        sum(CASE finish_rank WHEN 1 THEN 10 WHEN 2 THEN 8 WHEN 3 THEN 6 WHEN 4 THEN 4 WHEN 5 THEN 2 WHEN 6 THEN 1 END) AS pts
      FROM runs WHERE race_date >= p_month_from GROUP BY 1, 2) m),
    -- M の足した列（plan §2）: 月×コースの走数・1着・3着内、月の F の数と ST（F・L を除く）
    'course', (SELECT coalesce(jsonb_agg(c), '[]') FROM (
      SELECT racer_id AS r, to_char(race_date, 'YYYY-MM') AS m, course AS c, count(finish_rank) AS n,
        count(*) FILTER (WHERE finish_rank = 1) AS w1, count(*) FILTER (WHERE finish_rank <= 3) AS t3,
        count(*) FILTER (WHERE is_flying) AS fl,
        count(start_timing) FILTER (WHERE NOT coalesce(is_flying, false) AND NOT coalesce(is_late_start, false)) AS st_n,
        sum(start_timing) FILTER (WHERE NOT coalesce(is_flying, false) AND NOT coalesce(is_late_start, false)) AS st_sum
      FROM runs WHERE race_date >= p_before - 400 GROUP BY 1, 2, 3) c),
    -- 今節の前日までの着（同じ会場・前6日）。会場は race_id の場の番号
    'recent', (SELECT coalesce(jsonb_agg(x), '[]') FROM (
      SELECT racer_id AS r, race_date AS d, venue_code AS v, finish_rank AS pos
      FROM runs WHERE race_date >= p_before - 6) x)
  );
$$;
REVOKE ALL ON FUNCTION public.outer_alert_racer_history(integer[], date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.outer_alert_racer_history(integer[], date, date) TO service_role;
```

- 新人の走の行（成長モデルの履歴）は、`get_racer_runs` の型で別の RPC にするか、上の RPC に `rookie_runs` を足すかを実装の PR で決める。返すのは登録番号 >5069 の選手だけ
- monthly は研究の `fetch.js` の monthlySql と同じ集計だが、研究は has_result で絞らず、RPC は絞る（着の無い中止のレースで course の入った走があるときだけ out_n・out_in がずれる。件数は未検証。照合で差が出たらどちらかに揃える）。course は `fetch_more.js` の courseSql と同じ。違えば一致の照合（plan §7）で落ちる
- 外部キーは付けない（plan §4）
- 行の数: outer_alert_predictions は1日約130行（年に約5万行）、outer_alert_daily は1日1行、rookie_daily は1日約30行

## 試験（適用の前、手元の PGlite か SQL Editor の BEGIN … ROLLBACK）

1. 6要素でない配列・race_date と合わない race_id は CHECK で落ちる
2. p_top3_rookie[5] が値を持つ行に alert5_band を入れると落ちる
3. 同じ race_id を ON CONFLICT DO NOTHING で2回入れても、1行のまま中身が変わらない
4. anon で4表の SELECT が通り、INSERT は拒否。anon は RPC を EXECUTE できない
5. 走の多い選手を含む約800人で、RPC の EXPLAIN (ANALYZE, BUFFERS) が PostgREST の8秒の十分下（最悪の組で、目安 3秒以内、根拠なし）。超えるなら呼び出しを選手100人ずつに分けるか、first を別の RPC にし、monthly・course は `p_before - 400` で絞った CTE から読む。朝のジョブは時間切れで throw し、08:10 の回で再挑戦する

## 適用と戻し

- 適用: マイグレーションの PR（人）→ オーナーの db-apply → 事後の確認を1文で（SQL Editor は最後の文しか出さない）:
  `SELECT bool_and(c.relrowsecurity), bool_and(has_table_privilege('anon', c.oid, 'select')), bool_or(has_table_privilege('anon', c.oid, 'insert')), bool_or(has_table_privilege('anon', c.oid, 'truncate')), has_function_privilege('anon', 'public.outer_alert_racer_history(integer[], date, date)', 'execute'), has_function_privilege('authenticated', 'public.outer_alert_racer_history(integer[], date, date)', 'execute') FROM pg_class c WHERE c.relname IN ('outer_alert_predictions','outer_alert_daily','rookie_daily','rookie_milestones');` → true・true・false・false・false・false
- 戻し（公開の前）: ジョブを止めてから `BEGIN; SET LOCAL lock_timeout = '10s'; DROP FUNCTION IF EXISTS public.outer_alert_racer_history(integer[], date, date); DROP TABLE IF EXISTS public.rookie_milestones, public.rookie_daily, public.outer_alert_daily, public.outer_alert_predictions; COMMIT;`
- 戻し（公開の後）: 画面を外し、ジョブを止めるだけにする。締切の前に固定した値は作り直せないので、表は消さない。どうしても消すなら、先に CSV に書き出す
