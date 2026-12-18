-- 240: スタートの速さランキングに F の数を出すための、racer_st_ranking の2列（f_count・f_count_date）と、書き手の関数 compute_racer_latest_f
-- 経緯: AGENTS.md の安全の3「作り手はマイグレーションを作らない」の例外。オーナーが 2026-12-18 に窓口の会話で直接、作り手が DB 変更の PR を作ってよいと承認し、F の数を足すことも同日に答えた（窓口の報告）。窓口が審査（system-architect 2026-12-18）の後に許した。適用はオーナーの db-apply。
-- 設計: docs/design/racer-st-ranking/db-draft-f-count.md（#5176。審査 P1 2・P2 3・P3 4 を反映、事前確認 Q1・Q2 は窓口が claude_ro で確認済み）
-- 変更: 列2つ（NULL 可・既定なし。表は書き換わらない）と関数1つを足すだけ。既存の列・関数・ポリシーは変えない。冪等（IF NOT EXISTS・CREATE OR REPLACE）。
-- 順序: この SQL を当てる → 書き手（racerStRankingJob）の PR → 読み手（racerQueries9 の select に2列を足す）の PR。読み手が先だと列が無くてランキングのページが 400 で落ちる。
-- 当てる時: job が走らない時間（JST 06:10〜06:50 を避ける）。
-- 確かめ: scripts/maintenance/verify-racer-st-ranking-f-count-migration.js（2回流して落ちない・最新の行が選ばれる・NULL を飛ばす・権限）。
--   適用の後、所要を測る: EXPLAIN (ANALYZE) SELECT count(*) FROM public.compute_racer_latest_f(4400, 4499, date '2026-11-01'); で 055 の索引の Index Scan を見る（目安 1 秒以下、根拠なし）。
-- 戻し: 読み手と書き手の revert の両方が本番の定時の配備に出たのを確かめてから。BEGIN; DROP FUNCTION IF EXISTS public.compute_racer_latest_f(integer, integer, date); ALTER TABLE public.racer_st_ranking DROP COLUMN IF EXISTS f_count, DROP COLUMN IF EXISTS f_count_date; COMMIT;

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.racer_st_ranking
  ADD COLUMN IF NOT EXISTS f_count smallint,
  ADD COLUMN IF NOT EXISTS f_count_date date;

COMMENT ON COLUMN public.racer_st_ranking.f_count IS
  '最新の出走表の今期の F 数（race_entries.f_count）。取得時点の値で、そのレース以降の F は入らない。期をまたいだ値かどうかは読み手が f_count_date で見る。NULL は不明で 0 ではない';
COMMENT ON COLUMN public.racer_st_ranking.f_count_date IS 'f_count を取った出走表のレースの日';

-- 登録番号 [p_racer_from, p_racer_to] の選手ごとに、race_id が p_since 以降で f_count が入っている最新の出走表の行
CREATE OR REPLACE FUNCTION public.compute_racer_latest_f(p_racer_from integer, p_racer_to integer, p_since date)
RETURNS TABLE (racer_id integer, f_count smallint, f_count_date date)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT DISTINCT ON (e.racer_id) e.racer_id, e.f_count, substr(e.race_id, 1, 10)::date
    FROM race_entries e
   WHERE e.racer_id BETWEEN p_racer_from AND p_racer_to
     AND e.race_id >= to_char(p_since, 'YYYY-MM-DD')
     AND e.f_count IS NOT NULL
   ORDER BY e.racer_id, e.race_id DESC
$$;

COMMENT ON FUNCTION public.compute_racer_latest_f(integer, integer, date) IS
  '選手ごとの最新の出走表の F 数。書き手（Vercel Cron、service_role）が帯ごとに呼んで racer_st_ranking に書く';

REVOKE ALL ON FUNCTION public.compute_racer_latest_f(integer, integer, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_racer_latest_f(integer, integer, date) FROM anon;
REVOKE ALL ON FUNCTION public.compute_racer_latest_f(integer, integer, date) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.compute_racer_latest_f(integer, integer, date) TO service_role;

COMMIT;
