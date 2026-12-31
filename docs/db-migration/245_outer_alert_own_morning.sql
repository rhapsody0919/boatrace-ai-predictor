-- 245: 朝の AI 予想に、本人のコース別の成績を残す列 own_morning を足し、集計 RPC outer_alert_racer_history の st_all に回数3つを足す
-- 経緯: AGENTS.md の安全の3「作り手はマイグレーションを作らない」の例外。オーナーが 2026-12-31 15:45頃に窓口の会話で、このファイルを作る事だけを承認した。本番への適用は別の承認が要る。
-- 設計: docs/design/outer-boats-alert/own-db-draft.md（ADR-0124）。own_morning は表の権限に乗るので、足した後は anon・authenticated・article_ro から直接読める
--
-- 変更: NULL 可の列1つと、230 の関数の本体の写しに3行（fin_n・w1・t3）。前からある列・返りのキー・権限は変えない。冪等。コードの前後どちらで当ててもよい
--
-- 適用の時: 朝のジョブの窓（JST 07:00〜08:30）を避け、その日の最終レースの後にする。ロックが3秒取れなければ全部が戻るので、時間を置いて当て直す
--
-- 適用前の確認（読み取り。claude_ro）:
--   SELECT md5(p.prosrc) AS md5, p.provolatile, p.prosecdef, array_to_string(p.proconfig, ';') AS config, has_function_privilege('service_role', p.oid, 'execute') AS service_role, has_function_privilege('anon', p.oid, 'execute') AS anon, has_function_privilege('authenticated', p.oid, 'execute') AS authenticated, (SELECT count(*) FROM pg_proc WHERE proname = 'outer_alert_racer_history') AS functions, (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'outer_alert_predictions' AND column_name = 'own_morning') AS own_morning FROM pg_proc p WHERE p.oid = to_regprocedure('public.outer_alert_racer_history(integer[],date,integer)');
--   -> 07dd734d6fd26a7bd19ef6fb2b55392f, s, f, search_path=public, pg_temp, t, f, f, 1, 0
--   md5 が違えば止める（誰かが関数を変えている。今の定義から作り直す）
--
-- 適用後の確認（読み取りのみ。上と同じ文）:
--   -> d20de0baebd6d284ee9514a0be06cb9d, s, f, search_path=public, pg_temp, t, f, f, 1, 1
--
-- 戻し: 朝の予想の manifest を前の版へ戻すだけでよい（足した列と回数は、使われなければ害が無い）。関数も急いで戻す時だけ、
--   manifest を戻した後に、オーナーが SQL Editor で、頭に SET LOCAL lock_timeout = '3s'; を付けて 230 の
--   CREATE OR REPLACE FUNCTION public.outer_alert_racer_history から、その関数の REVOKE・GRANT までを1つのトランザクションで当て直す。列は消さない。
--   戻した後の確認: 上と同じ文 -> 07dd734d6fd26a7bd19ef6fb2b55392f, s, f, search_path=public, pg_temp, t, f, f, 1, 1

SET LOCAL lock_timeout = '3s';

ALTER TABLE public.outer_alert_predictions ADD COLUMN IF NOT EXISTS own_morning jsonb;
COMMENT ON COLUMN public.outer_alert_predictions.own_morning IS
  '朝の木に入れた本人のコース別の成績。rows は級の平均へ寄せた値で、本人の成績として画面・記事に出さない。rows の p_win は、表の列 p_win（AI の見込み）とは別の値。画面・記事は facts の回数（走った数は着のついた走）だけを使う';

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
          sum(r.start_timing) FILTER (WHERE NOT coalesce(r.is_flying, false) AND NOT coalesce(r.is_late_start, false)) AS st_sum,
          count(r.finish_rank) AS fin_n,
          count(*) FILTER (WHERE r.finish_rank = 1) AS w1,
          count(*) FILTER (WHERE r.finish_rank <= 3) AS t3
        FROM public.run_facts r JOIN public.race_facts f ON f.race_id = r.race_id
        WHERE r.racer_id = ANY (p_racer_ids) AND r.race_id < v_hi AND f.has_result
        GROUP BY 1, 2, 3) sa)
    )
  );
END
$$;
REVOKE ALL ON FUNCTION public.outer_alert_racer_history(integer[], date, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.outer_alert_racer_history(integer[], date, integer) TO service_role;
