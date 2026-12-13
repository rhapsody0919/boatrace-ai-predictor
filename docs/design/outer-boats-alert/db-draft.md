# 未審査の案。適用の根拠にしない

5号艇・6号艇アラートと新人の一覧の表と RPC の案（[plan.md](plan.md) §2・§4）。マイグレーションは作り手が作らない（AGENTS.md の安全の3）。人がマイグレーションの PR にし、番号は PR を作るときに origin/master の最大＋1。権限とポリシーの型は `docs/db-migration/226_slit_course_daily.sql` に合わせた（076 の後は GRANT しないと anon が読めない）。
審査: system-architect 2026-12-09（P1 2件・P2 8件を反映。下の「審査の反映」）

## SQL の案

```sql
SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.outer_alert_predictions (
  race_id        text        PRIMARY KEY,
  race_date      date        NOT NULL,
  racer_ids      integer[]   NOT NULL,
  p_win          real[]      NOT NULL,
  p_top2         real[]      NOT NULL,  -- 6艇の2着内（AI予想タブの表の「2着内」、画面のセッションの依頼 2026-12-09）。C1 の3連単の分布の周辺（p_win ≤ p_top2 ≤ p_top3 は分布から成り立つ。#4618）
  p_top3         real[]      NOT NULL,
  p_top3_rookie  real[]      NOT NULL,  -- 新人でない艇は NULL の要素
  is_female_race boolean     NOT NULL,
  alert5_band    smallint    CHECK (alert5_band BETWEEN 0 AND 2),
  alert6_band    smallint    CHECK (alert6_band BETWEEN 0 AND 2),
  inputs         jsonb       NOT NULL,  -- 朝に使った見込みの元の値（FR-4）。{"1":{"cls":"A1","nwr":6.5,"m2":38.2},"5":{…},"6":{…}}。race_entries は後で上書きされうる
  p_trifecta   real[]      NOT NULL,  -- 3連単120組の見込み。[w,j,k] の辞書順（1-2-3, 1-2-4, …, 6-5-4、w≠j≠k）。和は1（新人が1着の組もモデルの値）。画面の並びの折りたたみの元
  cond_top       jsonb,                 -- 1着の見込みの上位3艇（新人を除く）と、その艇が1着のときの2着・3着の上位2艇ずつ。[{"first":1,"next":[{"second":5,"p":0.31,"third":[{"boat":3,"p":0.28},{"boat":2,"p":0.25}]}, …2件]}, …]。p は 0〜1 の条件つきの見込み。second・third は新人も可。新人でない1着の候補が3艇に満たなければ件数を減らし、0艇なら NULL
  model_version  text        NOT NULL,
  generated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (left(race_id, 10) = to_char(race_date, 'YYYY-MM-DD')),
  CHECK (cond_top IS NULL OR (jsonb_typeof(cond_top) = 'array' AND jsonb_array_length(cond_top) BETWEEN 1 AND 3)),  -- 要素の形は広がりうるので縛らない
  -- 配列は1次元・添字1から・6要素（[5] が5号艇を指す。213 の finish_order と同じ型）
  CHECK (array_ndims(racer_ids) = 1 AND array_lower(racer_ids, 1) = 1 AND cardinality(racer_ids) = 6),
  CHECK (array_ndims(p_win) = 1 AND array_lower(p_win, 1) = 1 AND cardinality(p_win) = 6),
  CHECK (array_ndims(p_top2) = 1 AND array_lower(p_top2, 1) = 1 AND cardinality(p_top2) = 6),
  CHECK (array_ndims(p_top3) = 1 AND array_lower(p_top3, 1) = 1 AND cardinality(p_top3) = 6),
  CHECK (array_ndims(p_top3_rookie) = 1 AND array_lower(p_top3_rookie, 1) = 1 AND cardinality(p_top3_rookie) = 6),
  CHECK (array_ndims(p_trifecta) = 1 AND array_lower(p_trifecta, 1) = 1 AND cardinality(p_trifecta) = 120),
  -- 見込みの配列は中に NULL・範囲の外・NaN を持たない（列の NOT NULL は配列そのものにしか効かない。0 <= ALL は NULL の要素で NULL になり CHECK を通すので array_position も見る）
  CHECK (array_position(p_win, NULL) IS NULL AND 0 <= ALL(p_win) AND 1 >= ALL(p_win)),
  CHECK (array_position(p_top2, NULL) IS NULL AND 0 <= ALL(p_top2) AND 1 >= ALL(p_top2)),
  CHECK (array_position(p_top3, NULL) IS NULL AND 0 <= ALL(p_top3) AND 1 >= ALL(p_top3)),
  CHECK (array_position(p_trifecta, NULL) IS NULL AND 0 <= ALL(p_trifecta) AND 1 >= ALL(p_trifecta)),
  -- 新人の艇はアラートを出さない（plan §3）
  CHECK (alert5_band IS NULL OR p_top3_rookie[5] IS NULL),
  CHECK (alert6_band IS NULL OR p_top3_rookie[6] IS NULL)
);
CREATE INDEX IF NOT EXISTS outer_alert_predictions_date_idx ON public.outer_alert_predictions (race_date);

CREATE TABLE IF NOT EXISTS public.outer_alert_daily (
  race_date           date        PRIMARY KEY,
  boats               jsonb       NOT NULL,  -- {"5":{"all_n":…,"all_top3":…,"alert_n":…,"alert_top3":…},"6":{…}}
  alerts              jsonb       NOT NULL,  -- その日の帯のある行の結果 [{"race_id":…,"boat":5,"band":2,"pos":3,"excluded":false}, …]（昨日の結果の全件。画面は race_facts を読めない）
  calib               jsonb       NOT NULL,  -- その日の見込みの較正（/holmes）。{"top3":[{"lo":0,"hi":0.1,"n":…,"hit":…}, …10],"top2":[…],"win":[…]}
  rookie_day          jsonb       NOT NULL,  -- その日の新人の走 {"n":…,"top3":…}（月の平均の元。過去分は CLI で埋める）
  rookie_monthly_avg  jsonb       NOT NULL,  -- [{"m":"2026-11","n":…,"top3":…}, …] 新人全体。直近24か月の rookie_day を月で足し上げる
  generated_at        timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN public.outer_alert_daily.boats IS
  '返還・欠場の艇を含むレースと、1〜3着がそろわないレースを除く（研究の alert.py の prep と同じ）。all は全レース、alert はその艇に帯のある行。excluded=true の行は alerts に残し、n に数えない';
COMMENT ON COLUMN public.outer_alert_daily.calib IS
  '帯は 0.1 刻みの10個（lo ≤ p < hi、最後の帯だけ hi を含む）。母数は boats と同じ規則で除いたレースの艇。top3 は画面に出す値（新人の艇は p_top3_rookie）、win・top2 は新人の艇を除く。hit はその着の内に入った艇の数';
COMMENT ON COLUMN public.outer_alert_daily.rookie_monthly_avg IS
  '新人（登番 > 5069 で最初の走から730日以内）の、月ごとの has_result のレースの走。n は着の無い走（失格・欠場、pos=7）を含み、top3 は着が1〜3。rookie_daily.monthly_top3 と同じ関数で作る';

CREATE TABLE IF NOT EXISTS public.rookie_daily (
  race_date       date        NOT NULL,
  racer_id        integer     NOT NULL,
  first_run_date  date        NOT NULL,  -- run_facts での初出の日（公式のデビュー日ではない）。今日が初出なら今日
  runs_before     integer     NOT NULL,
  monthly_top3    jsonb       NOT NULL,  -- [{"m":"2026-11","n":31,"top3":7}, …]。n・top3 の定義は outer_alert_daily.rookie_monthly_avg と同じ
  race_ids        text[]      NOT NULL,
  generated_at    timestamptz NOT NULL DEFAULT now(),  -- upsert では DEFAULT が効かないので、書き手が payload に入れる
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
-- GRANT・REVOKE は1文に1表（verify-migration-rls は ON の直後の表しか見ない）
REVOKE ALL ON public.outer_alert_predictions FROM anon, authenticated;
REVOKE ALL ON public.outer_alert_daily FROM anon, authenticated;
REVOKE ALL ON public.rookie_daily FROM anon, authenticated;
REVOKE ALL ON public.rookie_milestones FROM anon, authenticated;
GRANT SELECT ON public.outer_alert_predictions TO anon, authenticated;
GRANT SELECT ON public.outer_alert_daily TO anon, authenticated;
GRANT SELECT ON public.rookie_daily TO anon, authenticated;
GRANT SELECT ON public.rookie_milestones TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.outer_alert_predictions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.outer_alert_daily TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rookie_daily TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rookie_milestones TO service_role;

-- 朝のジョブの集計（PostgREST では GROUP BY を流せない）。呼び出しは export.js が選手100人ずつ（service_role も PostgREST 経由は 8秒で切られる。
-- docs/knowledge/db-operations.md）。100人を超える呼び出しは DB の側で落とす。
-- 日付の絞りは race_id の文字で行う（run_facts の索引は (racer_id, race_id) だけ。race_id は日付で始まり、桁と区切りの位置が固定）
CREATE OR REPLACE FUNCTION public.outer_alert_racer_history(p_racer_ids integer[], p_before date, p_rookie_min integer)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_hi text;
  v_lo text;
BEGIN
  IF p_racer_ids IS NULL OR p_before IS NULL OR p_rookie_min IS NULL THEN
    RAISE EXCEPTION 'outer_alert_racer_history: 引数に NULL がある';
  END IF;
  IF cardinality(p_racer_ids) NOT BETWEEN 1 AND 100 OR array_position(p_racer_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'outer_alert_racer_history: 選手は1〜100人で NULL を含まない（%人）', cardinality(p_racer_ids);
  END IF;
  v_hi := to_char(p_before, 'YYYY-MM-DD');  -- 当日を含まない
  v_lo := to_char((date_trunc('month', p_before::timestamp) - interval '12 months')::date, 'YYYY-MM-DD');  -- 月の窓は最長12か月（コース別）
  RETURN (
    WITH ids AS (SELECT DISTINCT unnest(p_racer_ids) AS racer_id),
    -- 最初の走: 選手ごとに索引を race_id の順に読み、has_result の最初の1行で止める
    d0 AS (
      SELECT i.racer_id, fr.d
      FROM ids i LEFT JOIN LATERAL (
        SELECT left(r.race_id, 10)::date AS d
        FROM public.run_facts r JOIN public.race_facts f ON f.race_id = r.race_id
        WHERE r.racer_id = i.racer_id AND r.race_id < v_hi AND f.has_result
        ORDER BY r.race_id LIMIT 1) fr ON true
    ),
    -- 最初の女子戦: 女子戦の集合との semi-join（男子選手で全部の走の heap を読まない。日付は race_id から作り index-only scan で済ませる）。
    -- field_gender は欠場の艇を除いて決まるので、欠場した男子のいるレースも 'female' になりうる。研究の fem_first と同じく、その男子にも日付が付く
    fem AS (
      SELECT r.racer_id, left(min(r.race_id), 10)::date AS df
      FROM public.run_facts r
      WHERE r.racer_id = ANY (p_racer_ids) AND r.race_id < v_hi
        AND r.race_id IN (SELECT f.race_id FROM public.race_facts f WHERE f.field_gender = 'female' AND f.has_result AND f.race_id < v_hi)
      GROUP BY r.racer_id
    ),
    -- 直近12か月の走。monthly は研究の fetch.js と同じく has_result で絞らない。course・recent は has_result だけ
    runs AS (
      SELECT r.racer_id, r.race_date, r.boat_number, r.course, r.finish_rank, r.is_flying, r.is_late_start, r.start_timing,
        f.venue_code, f.has_result, array_position(f.finish_order, r.boat_number) AS order_pos
      FROM public.run_facts r JOIN public.race_facts f ON f.race_id = r.race_id
      WHERE r.racer_id = ANY (p_racer_ids) AND r.race_id >= v_lo AND r.race_id < v_hi
    ),
    -- 新人（登番 > p_rookie_min で、最初の走が730日以内）の全部の走。着は研究の history() と同じ finish_order の中の位置（無ければ7）
    rook AS (
      SELECT r.racer_id, r.race_date, f.race_number, coalesce(array_position(f.finish_order, r.boat_number), 7) AS pos
      FROM d0 JOIN public.run_facts r ON r.racer_id = d0.racer_id JOIN public.race_facts f ON f.race_id = r.race_id
      WHERE d0.racer_id > p_rookie_min AND d0.d >= p_before - 730 AND r.race_id < v_hi AND f.has_result
    )
    SELECT jsonb_build_object(
      'first', (SELECT coalesce(jsonb_object_agg(d0.racer_id, jsonb_build_object('run', d0.d, 'female', fem.df)), '{}')
                FROM d0 LEFT JOIN fem ON fem.racer_id = d0.racer_id),
      -- 研究の fetch.js の monthlySql と同じ集計。p_before の月（途中の月）も返る。使う窓は前月末までなので predict.py が捨てる
      'monthly', (SELECT coalesce(jsonb_agg(mo ORDER BY mo.r, mo.m), '[]') FROM (
        SELECT racer_id AS r, to_char(race_date, 'YYYY-MM') AS m,
          count(*) FILTER (WHERE boat_number >= 4 AND course IS NOT NULL) AS out_n,
          count(*) FILTER (WHERE boat_number >= 4 AND course BETWEEN 1 AND 3) AS out_in,
          count(finish_rank) AS fin_n,
          sum(CASE finish_rank WHEN 1 THEN 10 WHEN 2 THEN 8 WHEN 3 THEN 6 WHEN 4 THEN 4 WHEN 5 THEN 2 WHEN 6 THEN 1 END) AS pts
        FROM runs GROUP BY 1, 2) mo),
      -- 研究の fetch_more.js の courseSql と同じ集計（月×コース。c が NULL の行も F・ST の和に要る）
      'course', (SELECT coalesce(jsonb_agg(co ORDER BY co.r, co.m, co.c), '[]') FROM (
        SELECT racer_id AS r, to_char(race_date, 'YYYY-MM') AS m, course AS c, count(finish_rank) AS n,
          count(*) FILTER (WHERE finish_rank = 1) AS w1, count(*) FILTER (WHERE finish_rank <= 3) AS t3,
          count(*) FILTER (WHERE is_flying) AS fl,
          count(start_timing) FILTER (WHERE NOT coalesce(is_flying, false) AND NOT coalesce(is_late_start, false)) AS st_n,
          sum(start_timing) FILTER (WHERE NOT coalesce(is_flying, false) AND NOT coalesce(is_late_start, false)) AS st_sum
        FROM runs WHERE has_result GROUP BY 1, 2, 3) co),
      -- 今節の前日までの着（研究の rolling('6D', closed='left') と同じく前6日〜前日）。pos は研究の pos と同じ finish_order の中の位置。
      -- 無ければ NULL（研究の pos=7、0点で sr_n に数える）
      'recent', (SELECT coalesce(jsonb_agg(re ORDER BY re.r, re.d), '[]') FROM (
        SELECT racer_id AS r, race_date AS d, venue_code AS v, order_pos AS pos
        FROM runs WHERE has_result AND race_date >= p_before - 6) re),
      'rookie_runs', (SELECT coalesce(jsonb_agg(k ORDER BY k.r, k.d, k.rn), '[]') FROM (
        SELECT racer_id AS r, race_date AS d, race_number AS rn, pos FROM rook) k),
      -- 平均 ST の材料だけ 2019-04 から（研究は窓の和を 2019-04 からの累積和の差で取り、浮動小数の最後の桁まで合わせるには全部の月が要る。
      -- alert-model の照合 2026-12-09）。行は courseSql と同じ (r, m, c) の全部で、st_n = 0 の行も落とさない（pandas の和の Kahan の補正で値が変わる）
      'st_all', (SELECT coalesce(jsonb_agg(sa ORDER BY sa.r, sa.m, sa.c), '[]') FROM (
        SELECT r.racer_id AS r, to_char(r.race_date, 'YYYY-MM') AS m, r.course AS c,
          count(r.start_timing) FILTER (WHERE NOT coalesce(r.is_flying, false) AND NOT coalesce(r.is_late_start, false)) AS st_n,
          sum(r.start_timing) FILTER (WHERE NOT coalesce(r.is_flying, false) AND NOT coalesce(r.is_late_start, false)) AS st_sum
        FROM public.run_facts r JOIN public.race_facts f ON f.race_id = r.race_id
        WHERE r.racer_id = ANY (p_racer_ids) AND r.race_id < v_hi AND f.has_result
        GROUP BY 1, 2, 3) sa)
    )
  );
END
$$;
REVOKE ALL ON FUNCTION public.outer_alert_racer_history(integer[], date, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.outer_alert_racer_history(integer[], date, integer) TO service_role;
```

### RPC の返す物と研究との対応

| キー | 中身 | 研究の出所 | 差 |
|---|---|---|---|
| first | 選手 → {run: has_result の走の最初の日, female: 最初の女子戦の日}（p_before より前。無ければ null） | features.py の `first`・`fem_first`（features-all の全期間の min） | 差なし。今日が初出の選手は run が null → predict.py が今日にする |
| monthly | 選手×月の out_n・out_in・fin_n・pts（今日の月の12か月前の1日から前日まで。has_result で絞らない） | fetch.js の monthlySql | 差なし |
| course | 選手×月×コースの n・w1・t3・fl・st_n・st_sum（has_result だけ） | fetch_more.js の courseSql | 差なし |
| recent | 前6日〜前日の走（選手・日・会場・finish_order の中の位置） | more_model.py の sr_pts・sr_n（features の pos） | 差なし |
| rookie_runs | 新人の全部の走（日・R・finish_order の中の位置、無ければ7） | rookie_growth.py の history() の入力 | 差なし。730日を超えた選手は返さない（成長モデルを当てない） |
| st_all | 選手×月×コースの st_n・st_sum（2019-04 から前日まで、has_result だけ、st_n = 0 の行も返す） | fetch_more.js の courseSql の st_n・st_sum（more_model.py の st6 の累積和） | 差なし。浮動小数の最後の桁まで合わせるため全部の月を返す |

- 着の出どころ: 研究の pos は finish_order の中の位置（features.py の `fo.index(b)+1`）。kb の期の同着は艇番の順に詰めてある（raceFactsKb.js）ので、run_facts.finish_rank（同着は同じ着）とは違う。研究と同じ値にするため recent・rookie_runs は finish_order から作る。course は研究の courseSql どおり finish_rank
- 月の窓を12か月に絞る: 使う窓は前付け6か月・調子9か月・コース別12か月・F と ST 6か月（plan §2）で、12か月より前は使わない
- 数の型: count は bigint、st_sum は numeric で、jsonb の中では数になる。export.js が Number にそろえる
- 8秒への備え（目安、根拠なし）: 100人ずつ（1日約800人で8回）。重いのは st_all（選手の全部の走を読む。100人で最大約6万行の返り、推定）・最初の走の LATERAL（has_result の走で1〜2行で止まる）・女子戦の semi-join。下の試験で男子の多い組が 3000 ms を超えたら、部分索引 `CREATE INDEX IF NOT EXISTS race_facts_female_idx ON public.race_facts (race_id) WHERE field_gender = 'female' AND has_result;`（約3.5万行の推定）を足す。既存の表への DDL なので、facts の書き手（30分ごと）の合間に当てる。それでも超えるなら呼び出しを50人に下げる
- racer_sex で女子選手に絞る形は使わない（field_gender は欠場の艇を除いて決まり、研究の fem_first とずれる）
- 時間切れは throw し、朝のジョブを赤にして 08:10 の回で再挑戦する（plan §1）
- 外部キーは付けない（plan §4）
- 行の数: outer_alert_predictions は1日約130行（年に約5万行）、outer_alert_daily は1日1行、rookie_daily は1日約30行

### 書き手の決まり（6a・6b）

- outer_alert_predictions: 全部のキーを明示して書く（alert5_band: null 等。バルク insert でキーの集合がずれると NULL で埋まる）。`ignoreDuplicates: true`
- rookie_daily: upsert なので generated_at を payload に入れる。今日が初出の選手は first_run_date に今日を入れる
- rookie_milestones・outer_alert_daily の alerts と boats の母数は、同じ純粋関数で作る

## 適用の前の確かめ（Claude、claude_ro）

RPC の本文の変数（v_hi・v_lo・p_racer_ids）を literal に置き換えた SELECT を `EXPLAIN (ANALYZE, BUFFERS)` し、次を記録する（`EXPLAIN ANALYZE SELECT f(...)` は関数の中の計画を出さない）。

- 組: 男子の多い組（今日の出走の登番の小さい順に100人）と、新人の多い組（大きい順に100人）
- 見る物: Execution Time、run_facts の Heap Fetches、Index Cond に race_id の範囲が入っているか
- 足りなければ上の部分索引を案に足す

## 試験（オーナー、SQL Editor。1回流して最後の文の結果を見る）

SQL Editor は最後の文の結果しか出さない。試験は全部1つの DO にまとめ、最後に必ず `RAISE EXCEPTION 'PASS …'` で取引ごと戻し、結果を文で見せる（PASS で始まれば全部通過。`Tn:` で始まればその試験が落ちた）。

```sql
BEGIN;
-- ここに上の「SQL の案」の塊（SET LOCAL lock_timeout から GRANT EXECUTE まで）を貼る
SET LOCAL statement_timeout = '8s';
DO $t$
DECLARE n int; v jsonb; tri real[] := array_fill((1.0 / 120)::real, ARRAY[120]); t0 timestamptz; ms_old numeric; ms_new numeric; ids int[]; one int; priv text;
BEGIN
  -- T1. 6要素でない配列・1次元でない配列・race_date と合わない race_id は CHECK で落ちる
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, inputs, p_trifecta, model_version)
    VALUES ('2026-12-10-01-01', '2026-12-10', '{1,2,3,4,5}', '{.1,.1,.1,.1,.1,.1}', '{.3,.3,.3,.3,.3,.3}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, '{}', tri, 't');
    RAISE EXCEPTION 'T1a: 5要素が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, inputs, p_trifecta, model_version)
    VALUES ('2026-12-10-01-01', '2026-12-10', '{{1,2,3},{4,5,6}}', '{.1,.1,.1,.1,.1,.1}', '{.3,.3,.3,.3,.3,.3}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, '{}', tri, 't');
    RAISE EXCEPTION 'T1b: 2次元の配列が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, inputs, p_trifecta, model_version)
    VALUES ('2026-12-11-01-01', '2026-12-10', '{1,2,3,4,5,6}', '{.1,.1,.1,.1,.1,.1}', '{.3,.3,.3,.3,.3,.3}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, '{}', tri, 't');
    RAISE EXCEPTION 'T1c: 日付の違う race_id が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- T1d. p_trifecta は120要素
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, inputs, p_trifecta, model_version)
    VALUES ('2026-12-10-01-01', '2026-12-10', '{1,2,3,4,5,6}', '{.1,.1,.1,.1,.1,.1}', '{.3,.3,.3,.3,.3,.3}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, '{}', tri[1:119], 't');
    RAISE EXCEPTION 'T1d: 119要素の p_trifecta が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- T1f. p_trifecta の形と中身（無い・2次元・添字0から・NULL の要素・1を超える要素は落ちる）
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, inputs, model_version)
    VALUES ('2026-12-10-01-01', '2026-12-10', '{1,2,3,4,5,6}', '{.1,.1,.1,.1,.1,.1}', '{.3,.3,.3,.3,.3,.3}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, '{}', 't');
    RAISE EXCEPTION 'T1f1: p_trifecta の無い行が通った';
  EXCEPTION WHEN not_null_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, inputs, p_trifecta, model_version)
    VALUES ('2026-12-10-01-01', '2026-12-10', '{1,2,3,4,5,6}', '{.1,.1,.1,.1,.1,.1}', '{.3,.3,.3,.3,.3,.3}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, '{}', array_fill((1.0 / 120)::real, ARRAY[2, 60]), 't');
    RAISE EXCEPTION 'T1f2: 2次元の p_trifecta が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, inputs, p_trifecta, model_version)
    VALUES ('2026-12-10-01-01', '2026-12-10', '{1,2,3,4,5,6}', '{.1,.1,.1,.1,.1,.1}', '{.3,.3,.3,.3,.3,.3}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, '{}', array_fill((1.0 / 120)::real, ARRAY[120], ARRAY[0]), 't');
    RAISE EXCEPTION 'T1f3: 添字0からの p_trifecta が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, inputs, p_trifecta, model_version)
    VALUES ('2026-12-10-01-01', '2026-12-10', '{1,2,3,4,5,6}', '{.1,.1,.1,.1,.1,.1}', '{.3,.3,.3,.3,.3,.3}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, '{}', tri[1:119] || NULL::real, 't');
    RAISE EXCEPTION 'T1f4: NULL の要素が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, inputs, p_trifecta, model_version)
    VALUES ('2026-12-10-01-01', '2026-12-10', '{1,2,3,4,5,6}', '{.1,.1,.1,.1,.1,.1}', '{.3,.3,.3,.3,.3,.3}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, '{}', tri[1:119] || 1.5::real, 't');
    RAISE EXCEPTION 'T1f5: 1を超える要素が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, inputs, p_trifecta, model_version)
    VALUES ('2026-12-10-01-01', '2026-12-10', '{1,2,3,4,5,6}', '{.1,null,.1,.1,.1,.1}', '{.3,.3,.3,.3,.3,.3}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, '{}', tri, 't');
    RAISE EXCEPTION 'T1f6: p_win の NULL の要素が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- T1e. cond_top は NULL か 1〜3件の配列
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, inputs, p_trifecta, cond_top, model_version)
    VALUES ('2026-12-10-01-01', '2026-12-10', '{1,2,3,4,5,6}', '{.1,.1,.1,.1,.1,.1}', '{.3,.3,.3,.3,.3,.3}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, '{}', tri, '[{},{},{},{}]', 't');
    RAISE EXCEPTION 'T1e: 4件の cond_top が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- T2. 5号艇が新人（p_top3_rookie[5] が値を持つ）の行に alert5_band は入らない
  BEGIN
    INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, alert5_band, inputs, p_trifecta, model_version)
    VALUES ('2026-12-10-01-02', '2026-12-10', '{1,2,3,4,5,6}', '{.1,.1,.1,.1,.1,.1}', '{.3,.3,.3,.3,.3,.3}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,.3,null}', false, 1, '{}', tri, 't');
    RAISE EXCEPTION 'T2: 新人の艇のアラートが通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- T3. 同じ race_id を ON CONFLICT DO NOTHING で2回入れても1行のまま、中身は最初の値
  INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, alert6_band, inputs, p_trifecta, model_version)
  VALUES ('2026-12-10-01-03', '2026-12-10', '{1,2,3,4,5,6}', '{.1,.1,.1,.1,.1,.1}', '{.3,.3,.3,.3,.3,.3}', '{.5,.5,.5,.5,.5,.5}', '{null,null,null,null,null,null}', false, 2, '{}', tri, 'first')
  ON CONFLICT (race_id) DO NOTHING;
  INSERT INTO public.outer_alert_predictions (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_top3_rookie, is_female_race, alert6_band, inputs, p_trifecta, model_version)
  VALUES ('2026-12-10-01-03', '2026-12-10', '{1,2,3,4,5,6}', '{.2,.2,.2,.2,.2,.2}', '{.3,.3,.3,.3,.3,.3}', '{.6,.6,.6,.6,.6,.6}', '{null,null,null,null,null,null}', true, 0, '{}', tri, 'second')
  ON CONFLICT (race_id) DO NOTHING;
  SELECT count(*) INTO n FROM public.outer_alert_predictions WHERE race_id = '2026-12-10-01-03' AND model_version = 'first' AND alert6_band = 2;
  IF n <> 1 THEN RAISE EXCEPTION 'T3: 2回目で書き換わった'; END IF;
  -- T4. rookie_milestones の kind は3つだけ
  BEGIN
    INSERT INTO public.rookie_milestones (racer_id, kind, achieved_on, race_id, days_since_debut, run_no)
    VALUES (5100, 'first_2nd', '2026-12-10', '2026-12-10-01-01', 10, 3);
    RAISE EXCEPTION 'T4: 知らない kind が通った';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- T5. 101人・NULL・空は落ちる
  BEGIN PERFORM public.outer_alert_racer_history(ARRAY(SELECT generate_series(1, 101)), DATE '2026-12-09', 5069); RAISE EXCEPTION 'T5a: 101人が通った';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'T5%' THEN RAISE; END IF; END;
  BEGIN PERFORM public.outer_alert_racer_history(ARRAY[1, NULL]::int[], DATE '2026-12-09', 5069); RAISE EXCEPTION 'T5b: NULL の要素が通った';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'T5%' THEN RAISE; END IF; END;
  -- T6. 速さ（8秒の中。男子の多い組＝登番の小さい順、新人の多い組＝大きい順）
  ids := ARRAY(SELECT DISTINCT racer_id FROM public.race_entries WHERE race_id LIKE '2026-12-08%' AND racer_id IS NOT NULL ORDER BY 1 LIMIT 100);
  t0 := clock_timestamp(); v := public.outer_alert_racer_history(ids, DATE '2026-12-09', 5069);
  ms_old := round(extract(epoch FROM clock_timestamp() - t0) * 1000);
  ids := ARRAY(SELECT DISTINCT racer_id FROM public.race_entries WHERE race_id LIKE '2026-12-08%' AND racer_id IS NOT NULL ORDER BY 1 DESC LIMIT 100);
  t0 := clock_timestamp(); PERFORM public.outer_alert_racer_history(ids, DATE '2026-12-09', 5069);
  ms_new := round(extract(epoch FROM clock_timestamp() - t0) * 1000);
  -- T7. 形と、走の多い選手1人の直の数との一致（race_id の範囲の誤りを捕まえる）
  IF NOT (v ? 'first' AND jsonb_typeof(v->'monthly') = 'array' AND jsonb_typeof(v->'course') = 'array'
          AND jsonb_typeof(v->'recent') = 'array' AND jsonb_typeof(v->'rookie_runs') = 'array' AND jsonb_typeof(v->'st_all') = 'array') THEN
    RAISE EXCEPTION 'T7a: RPC の形が違う %', left(v::text, 200);
  END IF;
  one := (SELECT min(racer_id) FROM public.race_entries WHERE race_id LIKE '2026-12-08%');
  v := public.outer_alert_racer_history(ARRAY[one], DATE '2026-12-09', 5069);
  IF (SELECT coalesce(sum((x->>'n')::int), 0) FROM jsonb_array_elements(v->'course') x) <> (
      SELECT count(r.finish_rank) FROM public.run_facts r JOIN public.race_facts f ON f.race_id = r.race_id
      WHERE r.racer_id = one AND f.has_result AND r.race_date >= (date_trunc('month', DATE '2026-12-09') - interval '12 months')::date AND r.race_date < DATE '2026-12-09') THEN
    RAISE EXCEPTION 'T7b: course の n の和が直の数と違う（選手 %）', one;
  END IF;
  IF (SELECT coalesce(sum((x->>'st_n')::int), 0) FROM jsonb_array_elements(v->'st_all') x) <> (
      SELECT count(r.start_timing) FILTER (WHERE NOT coalesce(r.is_flying, false) AND NOT coalesce(r.is_late_start, false))
      FROM public.run_facts r JOIN public.race_facts f ON f.race_id = r.race_id
      WHERE r.racer_id = one AND f.has_result AND r.race_date < DATE '2026-12-09') THEN
    RAISE EXCEPTION 'T7d: st_all の st_n の和が全期間の直の数と違う（選手 %）', one;
  END IF;
  IF (v->'first'->one::text->>'run')::date IS DISTINCT FROM (
      SELECT min(r.race_date) FROM public.run_facts r JOIN public.race_facts f ON f.race_id = r.race_id
      WHERE r.racer_id = one AND f.has_result AND r.race_date < DATE '2026-12-09') THEN
    RAISE EXCEPTION 'T7c: first.run が直の min と違う（選手 %）', one;
  END IF;
  -- T8. 権限（後の「事後の確認」と同じ式）
  SELECT concat_ws(',', count(*) = 4, bool_and(c.relrowsecurity), bool_and(has_table_privilege('anon', c.oid, 'select')),
    bool_or(has_table_privilege('anon', c.oid, 'insert')), bool_or(has_table_privilege('anon', c.oid, 'truncate')))
  INTO priv FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace
    AND c.relname IN ('outer_alert_predictions', 'outer_alert_daily', 'rookie_daily', 'rookie_milestones');
  IF priv <> 't,t,t,f,f'
     OR has_function_privilege('anon', 'public.outer_alert_racer_history(integer[], date, integer)', 'execute')
     OR has_function_privilege('authenticated', 'public.outer_alert_racer_history(integer[], date, integer)', 'execute')
     OR NOT has_function_privilege('service_role', 'public.outer_alert_racer_history(integer[], date, integer)', 'execute') THEN
    RAISE EXCEPTION 'T8: 権限が違う（%）', priv;
  END IF;
  RAISE EXCEPTION 'PASS T1〜T8。速さ 男子の多い組 % ms・新人の多い組 % ms（目安 3000 ms 以下、根拠なし）', ms_old, ms_new;
END $t$;
ROLLBACK;
```

- 最後の RAISE で取引は中断し、何も残らない（RAISE の後の ROLLBACK は走らない。SQL Editor が中断した取引を残すかは未検証。残っていれば次に `ROLLBACK;` だけを流す）
- 速さが 3000 ms を超えたら、上の「8秒への備え」の順に直して流し直す。キャッシュが冷えた朝の値は、初日の 07:40 のジョブのログ（export.js が回ごとの ms を出す）で見る

## 適用と戻し

- 適用: マイグレーションの PR（人。番号は PR を作るときに origin/master の最大＋1。上の試験の PASS の文を PR 本文に）→ オーナーの db-apply（関数と REVOKE を含むので heavy）。足すだけなので、出ている版のコードと両立する
- 事後の確認を1文で（SQL Editor は最後の文しか出さない）。期待は `t,t,t,f,f,f,f,t,t`（concat_ws は真偽を t・f で出す）:

```sql
SELECT concat_ws(',', count(*) = 4, bool_and(c.relrowsecurity), bool_and(has_table_privilege('anon', c.oid, 'select')),
  bool_or(has_table_privilege('anon', c.oid, 'insert')), bool_or(has_table_privilege('anon', c.oid, 'truncate')),
  has_function_privilege('anon', 'public.outer_alert_racer_history(integer[], date, integer)', 'execute'),
  has_function_privilege('authenticated', 'public.outer_alert_racer_history(integer[], date, integer)', 'execute'),
  has_function_privilege('service_role', 'public.outer_alert_racer_history(integer[], date, integer)', 'execute'),
  (SELECT NOT prosecdef AND proconfig = '{"search_path=public, pg_temp"}' FROM pg_proc WHERE oid = 'public.outer_alert_racer_history(integer[], date, integer)'::regprocedure))
FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace
  AND c.relname IN ('outer_alert_predictions', 'outer_alert_daily', 'rookie_daily', 'rookie_milestones');
```

- 適用の後、朝のジョブ（H2）を動かす前に、export.js を手元でなく master の手動の workflow_dispatch で1回回し、ログの回ごとの ms が8秒の中にあることを確かめる
- 戻し（公開の前）: ジョブを止めてから `BEGIN; SET LOCAL lock_timeout = '10s'; DROP FUNCTION IF EXISTS public.outer_alert_racer_history(integer[], date, integer); DROP TABLE IF EXISTS public.rookie_milestones, public.rookie_daily, public.outer_alert_daily, public.outer_alert_predictions; COMMIT;`（部分索引を足していれば `DROP INDEX IF EXISTS public.race_facts_female_idx;` も）
- 戻し（公開の後）: 画面を外し、ジョブを止めるだけにする。締切の前に固定した値は作り直せないので、表は消さない。どうしても消すなら、先に CSV に書き出す

## 審査の反映（system-architect 2026-12-09）

| 指摘 | 対応 |
|---|---|
| P1 男子の female の LATERAL が冷えた朝に8秒を超えうる | 女子戦の集合との semi-join・race_id から日付（index-only scan）。部分索引は測ってから |
| P1 画面が anon で race_facts を読むと RLS で0行（エラーにならない） | outer_alert_daily に alerts（昨日の結果の全件）。FR-4 の確定後の着は race_results から（plan §5） |
| P2 monthly の has_result | monthly は絞らない、course・recent は絞る |
| P2 新人・前節の着の出どころ | finish_order の中の位置（研究の pos と同じ） |
| P2 関数の形 | plpgsql・変数で範囲・1〜100人の検査・`public, pg_temp` |
| P2 試験の結果が SQL Editor で見えない | 1つの DO と末尾の RAISE 'PASS'。中の計画は claude_ro で literal に |
| P2 事後の確認が表の欠けを見逃す | count・名前空間・service_role・prosecdef・proconfig |
| P2 ADR-0113 決定4（facts から作った値を匿名に出す） | plan §8 の ADR に1行足した |
| P2 見込みの元の値が後で上書きされうる | outer_alert_predictions.inputs |
| P2 新人の月の集計の母数 | COMMENT に定義、同じ関数で作る |
| P3 配列の次元・GRANT を1表ずつ・jsonb_agg の順・途中の月・generated_at・今日デビュー・キーの明示 | 反映 |

追記 2026-12-09（画面のセッションの依頼、オーナーの直し）: outer_alert_predictions.top_trifecta（出やすい並び）と cond_top（1着の上位3艇と、その艇が1着のとき2・3着に来やすい艇。推論・画面のセッションと名をそろえた）。作り方は検証中なので NULL を許す列として先に用意した（マイグレーションの後に列を足す手間を避ける）。

追記 2026-12-09（alert-model の照合）: RPC に st_all（平均 ST の材料を 2019-04 から）。

追記 2026-12-09（画面のセッションの依頼）: outer_alert_predictions.p_top2（6艇の2着内）、outer_alert_daily.calib（/holmes の較正の集計。画面は race_facts を読めないので朝のジョブが作る）。新人の月の平均は毎朝 rookie_day を書き、直近24か月を足し上げる（朝の読みが1日分で済み、RPC を足さない）

追記 2026-12-12（新人の月の平均の過去分、system-architect の審査）: rookie_monthly_avg は毎朝、前日より前の直近の行から引き継いでその日の rookie_day を足す（上の「直近24か月を足し上げる」を改める。行の rookie_day だけから積み直すと過去分が次の朝に消える）。過去分と、行の抜け・過去の日の回し直しで切れた鎖の直しは `scripts/maintenance/backfill-outer-alert-rookie-avg.js`（既にある行の rookie_day・rookie_monthly_avg だけを update。予測の無い日の行は作らない: boats が NOT NULL で、画面の直近30日の母数と期間がずれる）。朝のジョブ（07:40・08:10 JST）と重ねない。230 の列の COMMENT（過去分は CLI で埋める）は古いまま（マイグレーションが要る）

追記 2026-12-09（推論のセッションと合意、オーナーの cond_top の直し）: top_trifecta をやめ、outer_alert_predictions.p_trifecta（3連単120組の見込み、real[] の120要素、NOT NULL）を足した（列名は既存の race_odds.trifecta_all＝3連単のオッズの辞書と読み違えないよう p_trifecta、審査の指摘）。上位の並びは画面がここから作る。p_win・p_top2・p_top3・p_trifecta の中の NULL・範囲の外を CHECK で止める。cond_top は2着・3着の条件つきの見込みを持つ形へ（列の決まりは同じ1〜3件）。書き込みは長さ120・各要素0〜1・和の差1e-3以内を確かめ、外れたら止める。取り下げた名のキー（top_trifecta 等）が来たら止める

## 追補: RPC の索引（2026-12-10、未審査の案。適用の根拠にしない）

### 何が起きたか

- 230 の適用の後、朝のジョブの手の起動が2回とも Export の RPC で statement timeout（PostgREST の 8 秒）に掛かった。100人（8,201 ms で打ち切り、run 48475841418）、25人（8,276 ms で打ち切り、run 48490484852）。どちらも最初の組（今日の出走の登番の小さい25人 2538〜3460）
- 窓口が claude_ro で RPC の本体を同じ25人・p_before 2026-12-10 で `EXPLAIN (ANALYZE, BUFFERS)`: 5,546 ms、Buffers hit 204k・read 54.7k。温めた直後も read が約5万ページ残り、共有の buffer に収まらない
  - st_all（InitPlan 8）: hit 157k・read 31.7k。run_facts の Bitmap Heap Scan 20,870行（heap を行ごとに読む）と、race_facts_pkey の Index Scan 41,739回（has_result を見るため heap を読む）
  - 女子戦の semi-join（InitPlan 3）: hit 25k・read 20k。race_facts の Parallel Seq Scan（表の全部）
  - runs: hit 21.6k・read 3k。d0 は軽い
- 当座の手はコード（#4681: 1回10人、時間切れは半分に割る）。この追補は、1回の重さそのものを下げる索引の案

### 案（どれも既存の表への索引だけで、RPC・表の形は変えない）

| 印 | 索引 | 効く所 | 見込み（未検証） |
|---|---|---|---|
| I3 | `race_facts (race_id) WHERE field_gender = 'female' AND has_result` | 女子戦の semi-join（InitPlan 3）を表の全部の走査から小さい索引の index-only scan に | InitPlan 3 の read 約20k がほぼ消える |
| I2 | `race_facts (race_id) WHERE has_result` | st_all・d0 の「結果のある走か」を index-only に（race_facts の heap を読まない）。rook・runs は race_facts の他の列を読むので効かない | st_all の read の大半の可能性（race_facts は1行が太く、41,739回の読みが散る） |
| I1 | `run_facts (racer_id, race_id) INCLUDE (race_date, course, start_timing, is_flying, is_late_start)` | st_all の run_facts を index-only に。I3・I2 の後も run_facts の Bitmap Heap Scan の read が残るときだけ当てる（作るのが一番重く、大きい） | st_all の残り |

- index-only scan が heap を飛ばすのは、visibility map（VM）が all-visible のページだけ。race_facts（rule 5）と run_facts（RUN_FACTS_RULE_VERSION）は全行を書き直したことがあり、その後に VACUUM が回っていなければ Heap Fetches が残り、planner も index-only scan を選ばない（下の事前の確認で見る）。今後 rule_version を上げて全行を書き直したときも同じで、全行を書き直す CLI の手順に VACUUM を足すのは別の票
- 書きの重さ: 索引の列と部分索引の述語の列（has_result・field_gender）が変わる更新は HOT でなくなる。結果の確定で has_result が変わる race_facts の行は1日に数百行（目安、根拠なし）。値の変わらない upsert（upsertChangedRows）は書かない。重くなるのは kb の取り込みと全行の書き直し
- ロック: CONCURRENTLY は SHARE UPDATE EXCLUSIVE で、INSERT・UPDATE・SELECT を止めない。止めるのは同じ表の VACUUM・ANALYZE・DDL ともう1本の CONCURRENTLY（だから1文ずつ）
- I1 を当てた後の既存の `run_facts_racer_race_idx (racer_id, race_id)` は、キーが同じで不要になりうる。数週後に pg_stat_user_indexes の idx_scan を見て DROP INDEX CONCURRENTLY するかを決める
- 次の手（索引の後も10人で3秒（目安、根拠なし）を超えるとき）: st_all を (選手, 月, コース) の st_n・st_sum の月の集計の表にする。書き手と、過去分の取り込み・rule_version ごとの作り直しが要るので、ADR-0113 への追記と別の設計で。CLUSTER は ACCESS EXCLUSIVE で推さない

### 置き方

作り手はマイグレーションを作らない（AGENTS.md の安全の3）。人がマイグレーションの PR にする（番号は PR を作るときに origin/master の最大＋1）。050・055 と同じく、CONCURRENTLY の文はファイルにして SQL Editor で手で当て（トランザクションの中で動かないので db-apply では流さない、db-apply.md）、APPLIED.md に indisvalid の行を残す。

### 適用の前の確かめ（Claude、claude_ro）

1. VM と dead の行: `SELECT c.relname, c.relpages, c.relallvisible, s.n_dead_tup, s.last_autovacuum, s.last_vacuum FROM pg_class c JOIN pg_stat_user_tables s ON s.relid = c.oid WHERE c.relname IN ('run_facts', 'race_facts');`。relallvisible / relpages が低い（目安 0.9 未満、根拠なし）なら、索引の前にオーナーが VACUUM を流す（下の 0）
2. 大きさ: `SELECT relname, pg_size_pretty(pg_relation_size(oid)) FROM pg_class WHERE relname IN ('run_facts', 'race_facts', 'run_facts_racer_race_idx', 'race_facts_pkey');`（I1 の大きさは run_facts_racer_race_idx の2〜3倍の見込み、未検証。空きの容量と照らす）
3. 当てる直前: 長いトランザクションが無い（`SELECT pid, xact_start, state, left(query, 80) FROM pg_stat_activity WHERE xact_start < now() - interval '5 minutes';` が0行。CONCURRENTLY は古い snapshot の終わりを待つ）。kb の CLI と過去分の取り込み（BOA-1719）が動いていない

### 適用（オーナー、SQL Editor。1ブロックを1回の実行で、ブロックの間に下の確かめ）

0. （事前の確かめ 1 で低かったときだけ。1文ずつ）

```sql
VACUUM (ANALYZE) public.race_facts;
```

```sql
VACUUM (ANALYZE) public.run_facts;
```

1. I3

```sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS race_facts_female_idx ON public.race_facts (race_id) WHERE field_gender = 'female' AND has_result;
```

2. I2

```sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS race_facts_has_result_idx ON public.race_facts (race_id) WHERE has_result;
```

3. I1（I3・I2 の後の EXPLAIN で run_facts の Bitmap Heap Scan の read が残るときだけ）

```sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS run_facts_racer_race_cover_idx ON public.run_facts (racer_id, race_id) INCLUDE (race_date, course, start_timing, is_flying, is_late_start);
```

- 作成中は Claude が claude_ro で `SELECT * FROM pg_stat_progress_create_index;` を見る。SQL Editor の statement_timeout は未検証で、途中で切れると INVALID の索引が残る
- ブロックごとの確かめ（それまでに作った数だけ行があり、全部 t・t）: `SELECT indexrelid::regclass, indisvalid, indisready FROM pg_index WHERE indexrelid::regclass::text IN ('public.race_facts_female_idx', 'public.race_facts_has_result_idx', 'public.run_facts_racer_race_cover_idx', 'race_facts_female_idx', 'race_facts_has_result_idx', 'run_facts_racer_race_cover_idx');`
- `CREATE INDEX CONCURRENTLY IF NOT EXISTS` は INVALID の索引が残っていても NOTICE だけで飛ばす。f が出たら `DROP INDEX CONCURRENTLY IF EXISTS public.<名>;` を流してから同じブロックを流し直す（INVALID の索引も書き込みのたびに更新されるので放置しない）

### 適用の後の確かめ

1. Claude が claude_ro で同じ25人の本体を `EXPLAIN (ANALYZE, BUFFERS)` し直す。合格は、InitPlan 3 と st_all が Index Only Scan で、Heap Fetches がほぼ0。節点ごとの read を記録する（I1 を当てるかはここで決める）。claude_ro の EXPLAIN はリテラルに置き換えた本体で、plpgsql の generic plan とは計画が違いうる（RPC の EXECUTE は service_role だけ）
2. 速さの合否は、次の定時の朝のジョブ（冷えたキャッシュ）が出す RPC の組ごとの ms で決める。手で起動した直後の数字では決めない。10人の1回が 3 秒（目安、根拠なし）を切れば、export.js の RPC_CHUNK を上げるかを別に決める
3. 数週後: I1 を当てていれば、旧の run_facts_racer_race_idx の idx_scan を見る

### 戻し

1文ずつ: `DROP INDEX CONCURRENTLY IF EXISTS public.run_facts_racer_race_cover_idx;`・`DROP INDEX CONCURRENTLY IF EXISTS public.race_facts_has_result_idx;`・`DROP INDEX CONCURRENTLY IF EXISTS public.race_facts_female_idx;`（RPC は索引が無くても同じ結果を返す）

### 審査（system-architect 2026-12-10）

P1 1件（VM と Heap Fetches の確認）・P2 4件（ファイルにする・1ブロック1文・事前の確かめ・冷えたキャッシュで判定）・P3 3件（確かめの行数・旧の索引の扱い・HOT の述語の列）を上に反映した。表の「rook」は誤りで外した。I1 は I3・I2 を当てて測った後に決める
