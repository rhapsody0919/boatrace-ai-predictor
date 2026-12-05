-- 227: data_health の夜の鮮度に GA4 の日別（growth_ga4_daily）を足す
--
-- 背景: #3968 で growth-ga4-daily.yml を data_health の夜の項目（checks.js の nightly.growth_ga4）に載せたが、関数に
--   growth_ga4_daily が無く verify が赤になり、#3971 で除外に置いた。207（growth_gsc_daily）と同じ形で表の側から見る
--   （案 docs/design/ga4-daily/db-draft.md の「data_health の夜の鮮度」）。
--
-- 実装: scripts/lib/dataHealth/freshnessSql.js（NIGHTLY_FRESHNESS_ITEMS に growth_ga4_daily）・checks.js（nightly.growth_ga4）・
--   workflowCoverage.js（growth-ga4-daily.yml を除外から外す）。下の関数は
--   `node scripts/maintenance/render-data-health-functions.js data_health_nightly_freshness` の出力（手で書き写さない）。
--
-- 判定: GA4 の日次は JST 10 時台に 7daysAgo〜yesterday を取り直す。06:35 JST の評価（p_to = 前日）で
--   max(date) >= p_to - 2（kind=date_lag、lagDays=2）。平常の max(date) は p_to - 1 で余裕は1日（目安・根拠なし）。
--   series = 'site' の行だけを見る。observed は実際の max(date)。
--   GA4 のプロパティの時間帯は JST と確かめた（2026-12-05、claude_ro: 12/5 10:08 JST の取得の後の max(date) が 12/4）。
--
-- 変更: CREATE OR REPLACE FUNCTION・REVOKE・GRANT・COMMENT のみ（読み取りの関数。表・データは変えない。ロックなし・冪等）。
--   207 の data_health_nightly_freshness を上書きする。218（growth_ga4_daily）が先に当たっていること。
--
-- 適用の前提: lib の差分が master に入っていること（db-apply は master の SQL を当てる）。コードが本番に出た後、適用まで
--   の 06:35 JST の実行では関数が項目を返さず「検査を実行できませんでした」が1回通知されうる。マージの後、次の定時の
--   デプロイ（05:45・11:45・17:45 JST）の前に当てれば出ない。SQL が先に当たっても、古いコードは増えた項目を読まないだけ。
--   表に行が入った後に当てる（行が無いと ok=false・observed=null が毎朝出る。猶予で隠さない）。承認の前に読み取りで
--   SELECT max(date) FROM growth_ga4_daily WHERE series = 'site';  が JST の今日−2 以上かを見る。無ければ取り込みの初回の後に承認する。
-- 適用後の確認（読み取りのみ。関数は service_role だけが実行できるので呼ばない）:
--   SELECT pg_get_functiondef('data_health_nightly_freshness(date)'::regprocedure) LIKE '%growth_ga4_daily%';  -- true
--   SELECT has_function_privilege('anon', 'data_health_nightly_freshness(date)', 'EXECUTE');  -- false
--   翌朝の data_health に growth_ga4 の未達も「検査を実行できませんでした」も無い
-- 戻し: 先に lib の差分（freshnessSql.js・functions.js・checks.js）を revert して本番に出し、その後に
--   docs/db-migration/207_data_health_growth_gsc_freshness.sql を全文そのまま当て直す（逆の順だと 06:35 に「実行できません」が出る。
--   render-data-health-functions.js --migration 207… は functions.js の migration を書き換えた後は使えない）。

-- data_health_nightly_freshness
CREATE OR REPLACE FUNCTION data_health_nightly_freshness(p_to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
SET statement_timeout = '60s'
AS $data_health$
BEGIN
  IF p_to IS NULL THEN
    RAISE EXCEPTION 'data_health_nightly_freshness: p_to が NULL です';
  END IF;
  RETURN (
    select q.o from (
with w as (
  select ((p_to::date + time '21:00') at time zone 'Asia/Tokyo') as since
), y as (
  select
    exists (
      select 1 from races r join race_results rr on rr.race_id = r.race_id
      where r.race_date = p_to::date and r.cancellation_status is distinct from 'confirmed' and rr.rank1 is not null
    ) as had_results,
    exists (
      select 1 from bet_recommendations b
      join races r on r.race_id = b.race_id
      join race_results rr on rr.race_id = b.race_id
      where r.race_date = p_to::date and b.model_id = 'moriarty' and b.recommendation <> 'skip' and rr.rank1 is not null
    ) as had_moriarty_bets,
    exists (
      select 1 from races r join race_conditions c on c.race_id = r.race_id
      where r.race_date = p_to::date and r.race_grade in ('SG', 'G1') and c.series_day >= 4
        and r.cancellation_status is distinct from 'confirmed'
    ) as had_point_rank
)
select jsonb_build_object(
  'outcome_distribution', jsonb_build_object('applicable', true, 'ok', coalesce((select max(created_at) from outcome_distribution) >= (select since from w), false), 'observed', (select max(created_at) from outcome_distribution)),
  'exhibition_time_top_stats', jsonb_build_object('applicable', true, 'ok', coalesce((select max(created_at) from exhibition_time_top_stats) >= (select since from w), false), 'observed', (select max(created_at) from exhibition_time_top_stats)),
  'losing_technique_stats', jsonb_build_object('applicable', true, 'ok', coalesce((select max(created_at) from losing_technique_stats) >= (select since from w), false), 'observed', (select max(created_at) from losing_technique_stats)),
  'nige_outcome_distribution', jsonb_build_object('applicable', true, 'ok', coalesce((select max(created_at) from nige_outcome_distribution) >= (select since from w), false), 'observed', (select max(created_at) from nige_outcome_distribution)),
  'winning_technique_stats', jsonb_build_object('applicable', true, 'ok', coalesce((select max(created_at) from winning_technique_stats) >= (select since from w), false), 'observed', (select max(created_at) from winning_technique_stats)),
  'top_start_stats', jsonb_build_object('applicable', true, 'ok', coalesce((select max(created_at) from top_start_stats) >= (select since from w), false), 'observed', (select max(created_at) from top_start_stats)),
  'venue_technique_period_stats', jsonb_build_object('applicable', true, 'ok', coalesce((select max(last_updated) from venue_technique_period_stats) >= p_to::date + 1, false), 'observed', (select max(last_updated) from venue_technique_period_stats)),
  'st_course_baseline', jsonb_build_object('applicable', y.had_results, 'ok', coalesce((select max(window_end) from st_course_baseline) >= p_to::date - 1, false), 'observed', (select max(window_end) from st_course_baseline)),
  'nige_second_by_course', jsonb_build_object('applicable', y.had_results, 'ok', coalesce((select max(window_end) from nige_second_by_course) >= p_to::date - 1, false), 'observed', (select max(window_end) from nige_second_by_course)),
  'growth_gsc_daily', jsonb_build_object('applicable', true, 'ok', coalesce((select max(date) from growth_gsc_daily) >= p_to::date - 3, false), 'observed', (select max(date) from growth_gsc_daily)),
  'growth_ga4_daily', jsonb_build_object('applicable', true, 'ok', coalesce((select max(date) from growth_ga4_daily where series = 'site') >= p_to::date - 2, false), 'observed', (select max(date) from growth_ga4_daily where series = 'site')),
  'accuracy_summary', jsonb_build_object('applicable', true, 'ok', coalesce((select max(updated_at) from accuracy_cache where key = 'accuracy_summary') >= (select since from w), false), 'observed', (select max(updated_at) from accuracy_cache where key = 'accuracy_summary')),
  'unified_model_accuracy', jsonb_build_object('applicable', true, 'ok', coalesce((select max(updated_at) from accuracy_cache where key = 'unified_model_accuracy') >= (select since from w), false), 'observed', (select max(updated_at) from accuracy_cache where key = 'unified_model_accuracy')),
  'unified_volatility_accuracy', jsonb_build_object('applicable', true, 'ok', coalesce((select max(updated_at) from accuracy_cache where key = 'unified_volatility_accuracy') >= (select since from w), false), 'observed', (select max(updated_at) from accuracy_cache where key = 'unified_volatility_accuracy')),
  'race_history_cache', jsonb_build_object('applicable', true, 'ok', coalesce((select max(updated_at) from race_history_cache) >= (select since from w), false), 'observed', (select max(updated_at) from race_history_cache)),
  'racer_grade_cache', jsonb_build_object('applicable', true, 'ok', coalesce((select max(updated_at) from racer_grade_cache) >= (select since from w), false), 'observed', (select max(updated_at) from racer_grade_cache)),
  'model_performance_daily', jsonb_build_object('applicable', y.had_moriarty_bets, 'ok', coalesce((select max(date) from model_performance_daily where model_id = 'moriarty') >= p_to::date, false), 'observed', (select max(date) from model_performance_daily where model_id = 'moriarty')),
  'racer_series_points', jsonb_build_object('applicable', y.had_point_rank, 'ok', coalesce((select max(scraped_at) from racer_series_points) >= (select since from w), false), 'observed', (select max(scraped_at) from racer_series_points)),
  'venues', jsonb_build_object('applicable', true, 'ok', coalesce((select max(updated_at) from venues) >= (select since from w), false), 'observed', (select max(updated_at) from venues)),
  'racer_aggregated_stats', jsonb_build_object('applicable', y.had_results, 'ok', coalesce((select max(calculated_at) from racer_aggregated_stats) >= (select since from w), false), 'observed', (select max(calculated_at) from racer_aggregated_stats)),
  'venue_grade_boat_stats', jsonb_build_object('applicable', y.had_results, 'ok', coalesce((select max(updated_at) from venue_grade_boat_stats) >= (select since from w), false), 'observed', (select max(updated_at) from venue_grade_boat_stats))
) || jsonb_build_object('_since', (select since from w)) as o
from y
) q
  );
END
$data_health$;

REVOKE ALL ON FUNCTION data_health_nightly_freshness(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION data_health_nightly_freshness(date) TO service_role;
COMMENT ON FUNCTION data_health_nightly_freshness(date) IS 'データ健全性の日次監視: 夜の集計（前日22時〜当日1時 JST）と、前日までに取り込む日次の表の鮮度（最終の更新時刻・日付が締めまでに進んだか）。p_to は前日。項目は scripts/lib/dataHealth/functions.js の NIGHTLY_FRESHNESS_ITEMS';
