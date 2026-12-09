-- 230: 5号艇・6号艇アラートと新人の一覧の表4つと、朝のジョブの集計 RPC outer_alert_racer_history を足す
--   （docs/design/outer-boats-alert/db-draft.md、system-architect の審査 2回済み）。
--
-- 経緯: AGENTS.md の安全の3「作り手はマイグレーションを作らない」の例外。オーナーが 2026-12-09 に窓口の会話で
--   「マイグレーションの PR は作ってよい」と許可した。適用はオーナーの db-apply。番号は origin/master の最大 228 の次の 229 が
--   開いている #4575 に使われているため 230。
-- 変更: 表4つ（outer_alert_predictions・outer_alert_daily・rookie_daily・rookie_milestones）と関数1つを足すだけ。
--   既存の表・関数は変えない。冪等。書き手・読み手はまだ無い（画面は機能フラグで隠したまま）。
--   anon・authenticated は表の SELECT だけ。RPC の EXECUTE は service_role だけ（朝のジョブ）。
-- 適用前の確認（読み取り。claude_ro）: SELECT to_regclass('public.outer_alert_predictions'), to_regprocedure('public.outer_alert_racer_history(integer[],date,integer)'); -> NULL, NULL
-- 適用後の確認: db-draft.md「適用と戻し」の1文（期待は t,t,t,f,f,f,f,t,t）
-- 戻し（公開の前。ジョブを止めてから）:
--   BEGIN; SET LOCAL lock_timeout = '10s'; DROP FUNCTION IF EXISTS public.outer_alert_racer_history(integer[], date, integer);
--   DROP TABLE IF EXISTS public.rookie_milestones, public.rookie_daily, public.outer_alert_daily, public.outer_alert_predictions; COMMIT;
--   公開の後は表を消さない（締切の前に固定した値は作り直せない）。
-- 検証: PGlite の verify を scripts/maintenance に置く（本番には接続しない）

SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.outer_alert_predictions (
  race_id        text        PRIMARY KEY,
  race_date      date        NOT NULL,
  racer_ids      integer[]   NOT NULL,
  p_win          real[]      NOT NULL,
  p_top2         real[]      NOT NULL,  -- 6艇の2着内（AI予想タブの表の「2着内」、画面のセッションの依頼 2026-12-09）。p_win ≤ p_top2 ≤ p_top3 に抑えた値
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
