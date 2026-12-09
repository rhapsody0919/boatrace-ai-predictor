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


-- 朝のジョブの集計（PostgREST では GROUP BY を流せない）。has_result のレースの走だけ（研究の features-all・fetch_more.js と同じ母集団）。
-- 呼び出しは export.js が選手100人ずつに分ける（service_role も PostgREST 経由は 8秒で切られる。docs/knowledge/db-operations.md）。
-- 日付の絞りは race_id の文字で行う（run_facts の索引は (racer_id, race_id) だけ。race_id は日付で始まるので、race_id の範囲が日付の範囲になる）
CREATE OR REPLACE FUNCTION public.outer_alert_racer_history(p_racer_ids integer[], p_before date, p_rookie_min integer)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = public
AS $$
  WITH bounds AS (
    SELECT to_char(p_before, 'YYYY-MM-DD') AS hi,
      to_char(date_trunc('month', p_before) - interval '12 months', 'YYYY-MM-DD') AS lo  -- 月の窓は最長 12 か月（コース別）
  ),
  ids AS (SELECT DISTINCT unnest(p_racer_ids) AS racer_id),
  -- 最初の走・最初の女子戦: 選手ごとに索引を race_id の順に読み、最初の1行で止める（全期間の集計をしない）
  firsts AS (
    SELECT i.racer_id, fr.d AS d0, ff.d AS df
    FROM ids i CROSS JOIN bounds b
    LEFT JOIN LATERAL (
      SELECT r.race_date AS d FROM run_facts r JOIN race_facts f USING (race_id)
      WHERE r.racer_id = i.racer_id AND r.race_id < b.hi AND f.has_result ORDER BY r.race_id LIMIT 1) fr ON true
    LEFT JOIN LATERAL (
      SELECT r.race_date AS d FROM run_facts r JOIN race_facts f USING (race_id)
      WHERE r.racer_id = i.racer_id AND r.race_id < b.hi AND f.has_result AND f.field_gender = 'female' ORDER BY r.race_id LIMIT 1) ff ON true
  ),
  runs AS (
    SELECT r.racer_id, r.race_date, r.boat_number, r.course, r.finish_rank, r.is_flying, r.is_late_start, r.start_timing, f.venue_code
    FROM run_facts r JOIN race_facts f USING (race_id) CROSS JOIN bounds b
    WHERE r.racer_id = ANY (p_racer_ids) AND r.race_id >= b.lo AND r.race_id < b.hi AND f.has_result
  ),
  -- 新人（登番 > p_rookie_min で、最初の走が730日以内）の全部の走。成長モデルの履歴（研究の rookie_growth.py の history()）
  rook AS (
    SELECT r.racer_id, r.race_date, f.race_number, coalesce(r.finish_rank, 7) AS pos
    FROM firsts x JOIN run_facts r ON r.racer_id = x.racer_id JOIN race_facts f USING (race_id) CROSS JOIN bounds b
    WHERE x.racer_id > p_rookie_min AND x.d0 >= p_before - 730 AND r.race_id < b.hi AND f.has_result
  )
  SELECT jsonb_build_object(
    'first', (SELECT coalesce(jsonb_object_agg(racer_id, jsonb_build_object('run', d0, 'female', df)), '{}') FROM firsts),
    -- 研究の fetch.js の monthlySql と同じ集計（研究は has_result で絞らない。下の注）
    'monthly', (SELECT coalesce(jsonb_agg(mo), '[]') FROM (
      SELECT racer_id AS r, to_char(race_date, 'YYYY-MM') AS m,
        count(*) FILTER (WHERE boat_number >= 4 AND course IS NOT NULL) AS out_n,
        count(*) FILTER (WHERE boat_number >= 4 AND course BETWEEN 1 AND 3) AS out_in,
        count(finish_rank) AS fin_n,
        sum(CASE finish_rank WHEN 1 THEN 10 WHEN 2 THEN 8 WHEN 3 THEN 6 WHEN 4 THEN 4 WHEN 5 THEN 2 WHEN 6 THEN 1 END) AS pts
      FROM runs GROUP BY 1, 2) mo),
    -- 研究の fetch_more.js の courseSql と同じ集計（月×コース。c が NULL の行も F・ST の和に要る）
    'course', (SELECT coalesce(jsonb_agg(co), '[]') FROM (
      SELECT racer_id AS r, to_char(race_date, 'YYYY-MM') AS m, course AS c, count(finish_rank) AS n,
        count(*) FILTER (WHERE finish_rank = 1) AS w1, count(*) FILTER (WHERE finish_rank <= 3) AS t3,
        count(*) FILTER (WHERE is_flying) AS fl,
        count(start_timing) FILTER (WHERE NOT coalesce(is_flying, false) AND NOT coalesce(is_late_start, false)) AS st_n,
        sum(start_timing) FILTER (WHERE NOT coalesce(is_flying, false) AND NOT coalesce(is_late_start, false)) AS st_sum
      FROM runs GROUP BY 1, 2, 3) co),
    -- 今節の前日までの着（研究の rolling('6D', closed='left') と同じく、前6日〜前日）。着なしは pos が NULL（0点で数える）
    'recent', (SELECT coalesce(jsonb_agg(re), '[]') FROM (
      SELECT racer_id AS r, race_date AS d, venue_code AS v, finish_rank AS pos
      FROM runs WHERE race_date >= p_before - 6) re),
    'rookie_runs', (SELECT coalesce(jsonb_agg(k ORDER BY k.r, k.d, k.rn), '[]') FROM (
      SELECT racer_id AS r, race_date AS d, race_number AS rn, pos FROM rook) k)
  );
$$;
REVOKE ALL ON FUNCTION public.outer_alert_racer_history(integer[], date, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.outer_alert_racer_history(integer[], date, integer) TO service_role;
```

### RPC の返す物と研究との対応

| キー | 中身 | 研究の出所 | 差 |
|---|---|---|---|
| first | 選手 → {run: has_result の走の最初の日, female: 最初の女子戦の日}（p_before より前。無ければ null） | features.py の `first`・`fem_first`（features-all の全期間の min） | 差なし。今日が初出の選手は run が null → predict.py が今日にする |
| monthly | 選手×月の out_n・out_in・fin_n・pts（今日の月の12か月前の1日から前日まで） | fetch.js の monthlySql | 研究は has_result で絞らない。着の無い中止のレースで course の入った走があるときだけ out_n・out_in がずれる（件数は未検証。§7 の一致の照合で見る） |
| course | 選手×月×コースの n・w1・t3・fl・st_n・st_sum | fetch_more.js の courseSql | 差なし |
| recent | 前6日〜前日の走（選手・日・会場・着） | more_model.py の sr_pts・sr_n | 差なし |
| rookie_runs | 新人の全部の走（日・R・着。着なしは7） | rookie_growth.py の history() の入力 | 差なし。730日を超えた選手は返さない（成長モデルを当てない） |

- 月の窓を12か月に絞る: 使う窓は前付け6か月・調子9か月・コース別12か月・F と ST 6か月（plan §2）で、12か月より前は使わない
- 数の型: count は bigint、st_sum は numeric で、jsonb の中では数になる。export.js が Number にそろえる
- 8秒への備え（目安、根拠なし）: 呼び出しは100人ずつ（1日約800人で8回）。重いのは男子選手の female の LATERAL（女子戦が無いので全部の走を読む。1人あたり最大約2,000走）。下の試験5で、選手100人の最悪の組が3秒を超えたら、female の LATERAL を `EXISTS (SELECT 1 FROM racer_sex s WHERE s.racer_id = i.racer_id AND s.sex = 2)` で女子選手だけに絞る（field_gender は racer_sex から決めた列なので、男子選手に女子戦は無い。214・215）。それでも超えるなら人数を50に下げる
- 時間切れは throw し、朝のジョブを赤にして 08:10 の回で再挑戦する（plan §1）
- 外部キーは付けない（plan §4）
- 行の数: outer_alert_predictions は1日約130行（年に約5万行）、outer_alert_daily は1日1行、rookie_daily は1日約30行

## 試験（適用の前。SQL Editor で `BEGIN; … ROLLBACK;`。表と関数を作る上の SQL を同じ取引の頭に入れて流す）

```sql
-- 上の CREATE の塊のあとに続けて流し、最後に ROLLBACK する
DO $t$
DECLARE n int; v jsonb;
BEGIN
  -- 1. 6要素でない配列・race_date と合わない race_id は CHECK で落ちる
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top3, p_top3_rookie, is_female_race, model_version)
    VALUES ('2026-12-10-01-01', '2026-12-10', '{1,2,3,4,5}', '{.1,.1,.1,.1,.1,.1}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, 't');
    RAISE EXCEPTION 'T1a: 5要素が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top3, p_top3_rookie, is_female_race, model_version)
    VALUES ('2026-12-11-01-01', '2026-12-10', '{1,2,3,4,5,6}', '{.1,.1,.1,.1,.1,.1}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, 't');
    RAISE EXCEPTION 'T1b: 日付の違う race_id が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- 2. 5号艇が新人（p_top3_rookie[5] が値を持つ）の行に alert5_band は入らない
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top3, p_top3_rookie, is_female_race, alert5_band, model_version)
    VALUES ('2026-12-10-01-02', '2026-12-10', '{1,2,3,4,5,6}', '{.1,.1,.1,.1,.1,.1}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,.3,null}', false, 1, 't');
    RAISE EXCEPTION 'T2: 新人の艇のアラートが通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- 3. 同じ race_id を ON CONFLICT DO NOTHING で2回入れても1行のまま、中身は最初の値
  INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top3, p_top3_rookie, is_female_race, alert6_band, model_version)
  VALUES ('2026-12-10-01-03', '2026-12-10', '{1,2,3,4,5,6}', '{.1,.1,.1,.1,.1,.1}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, 2, 'first')
  ON CONFLICT (race_id) DO NOTHING;
  INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top3, p_top3_rookie, is_female_race, alert6_band, model_version)
  VALUES ('2026-12-10-01-03', '2026-12-10', '{1,2,3,4,5,6}', '{.2,.2,.2,.2,.2,.2}', '{.6,.6,.6,.6,.6,.6}', '{null,null,null,null,null,null}', true, 0, 'second')
  ON CONFLICT (race_id) DO NOTHING;
  SELECT count(*) INTO n FROM public.outer_alert_predictions WHERE race_id = '2026-12-10-01-03' AND model_version = 'first' AND alert6_band = 2;
  IF n <> 1 THEN RAISE EXCEPTION 'T3: 2回目で書き換わった'; END IF;
  -- 4. rookie_milestones の kind は3つだけ
  BEGIN
    INSERT INTO public.rookie_milestones (racer_id, kind, achieved_on, race_id, days_since_debut, run_no)
    VALUES (5100, 'first_2nd', '2026-12-10', '2026-12-10-01-01', 10, 3);
    RAISE EXCEPTION 'T4: 知らない kind が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- 5. RPC の形: 実在の選手で4つのキーと rookie_runs が配列で返る（中身の正しさは plan §7 の一致の照合で見る）
  v := public.outer_alert_racer_history(ARRAY(SELECT DISTINCT racer_id FROM public.run_facts WHERE race_id >= '2026-12-01' AND racer_id IS NOT NULL ORDER BY 1 LIMIT 5), DATE '2026-12-09', 5069);
  IF NOT (v ? 'first' AND jsonb_typeof(v->'monthly') = 'array' AND jsonb_typeof(v->'course') = 'array'
          AND jsonb_typeof(v->'recent') = 'array' AND jsonb_typeof(v->'rookie_runs') = 'array') THEN
    RAISE EXCEPTION 'T5: RPC の形が違う %', left(v::text, 200);
  END IF;
  RAISE NOTICE '試験 1〜5 通過';
END $t$;
```

6. 速さ（同じ取引の中で。最悪の組＝登番の小さい順＝走の多い古い選手100人。`SET LOCAL statement_timeout = '8s'` で PostgREST と同じ上限にする）:

```sql
SET LOCAL statement_timeout = '8s';
EXPLAIN (ANALYZE, BUFFERS) SELECT public.outer_alert_racer_history(
  ARRAY(SELECT DISTINCT racer_id FROM public.race_entries WHERE race_id LIKE '2026-12-08%' AND racer_id IS NOT NULL ORDER BY 1 LIMIT 100),
  DATE '2026-12-09', 5069);
```

Execution Time が 3000 ms 以下（目安、根拠なし）なら通す。超えたら上の「8秒への備え」の順に直して流し直す。新人の多い組（`ORDER BY 1 DESC LIMIT 100`）も同じく流す。

7. 権限（ROLLBACK の前に）: 下の「事後の確認」の1文が true・true・false・false・false・false

## 適用と戻し

- 適用: マイグレーションの PR（人。番号は PR を作るときに origin/master の最大＋1。上の試験の結果を PR 本文に）→ オーナーの db-apply → 事後の確認を1文で（SQL Editor は最後の文しか出さない）:
  `SELECT bool_and(c.relrowsecurity), bool_and(has_table_privilege('anon', c.oid, 'select')), bool_or(has_table_privilege('anon', c.oid, 'insert')), bool_or(has_table_privilege('anon', c.oid, 'truncate')), has_function_privilege('anon', 'public.outer_alert_racer_history(integer[], date, integer)', 'execute'), has_function_privilege('authenticated', 'public.outer_alert_racer_history(integer[], date, integer)', 'execute') FROM pg_class c WHERE c.relname IN ('outer_alert_predictions','outer_alert_daily','rookie_daily','rookie_milestones');` → true・true・false・false・false・false
- 適用の後、朝のジョブ（H2）を動かす前に service_role の PostgREST で RPC を1回（export.js の `--dry-run`）呼び、8秒の中で返ることを確かめる
- 戻し（公開の前）: ジョブを止めてから `BEGIN; SET LOCAL lock_timeout = '10s'; DROP FUNCTION IF EXISTS public.outer_alert_racer_history(integer[], date, integer); DROP TABLE IF EXISTS public.rookie_milestones, public.rookie_daily, public.outer_alert_daily, public.outer_alert_predictions; COMMIT;`
- 戻し（公開の後）: 画面を外し、ジョブを止めるだけにする。締切の前に固定した値は作り直せないので、表は消さない。どうしても消すなら、先に CSV に書き出す
