-- 241: 記事の書き手のための読み取り専用ロール article_ro（設計 docs/design/article-ro/spec.md）
--
-- ⚠️ 本番へ未適用。適用はオーナー（CREATE ROLE を含むので db-apply は止める。SQL Editor で1回実行。手順は 166-runbook.md と同じ形）。
--   オーナーの承認: 2026-12-18（docs/design/article-ro/spec.md。作り手がこのマイグレーションを作ってよいことも同日）。
--
-- 数え方（claude_ro で確認、2026-12-18 16時台: GRANT の78表は本番に全部あり、全部 RLS 有効、ビューは0）:
--   GRANT 78表 = A 18表（policy が TO PUBLIC で article_ro にも効く。policy を足さない）＋ B 57表 ＋ outer_alert_daily（列を絞る）＋ race_pit_comments・race_pit_reports（列を絞る）
--   policy を足すのは B 57 ＋ 1 ＋ 2 = 60表。差の18表が A（predictions を含む）
--
-- 「非公開モデル」を読ませない決め（設計の決定3、docs/design/article-ro/spec.md）に当たらないことの根拠（src・api に読み手があるか）:
--   analogy_models: src/services/analogyService.js と src/utils/analogyContribution.js が読み、api/analogy/contribution.js が公開の API で返す（龍神ソナーの画面）
--   analogy_contribution_profiles: 同上
--   analogy_v16_snapshots: api/analogy/{similar,scenario,layer,facts}/[raceId].js が公開の API で run_id・stage・件数を引く（列は実行の記録だけで、モデルの出力本体は非公開の Storage にあり、この表に無い）
--   outer_alert_predictions: src/components/race/OuterAlertOneWin.jsx・OuterAlertBadgeCard.jsx・OuterAlertPredictionCards.jsx が画面に出す（外枠アラート。calib を持つ outer_alert_daily は列から外した）
--
-- claude_ro（166）との違い:
--   * BYPASSRLS を付けない。RLS は効いたまま（predictions の is_shadow=false の絞りが効く）
--   * ALTER DEFAULT PRIVILEGES を使わない。表は1つずつ GRANT（新しい表は明示の GRANT まで読めない）
--   * CONNECTION LIMIT 1
--   * policy が anon・authenticated 向けだけ、または無い表は article_ro に0行になるので、article_ro_read を足す
--   * 末尾の DO ブロック: 166 の検査＋「RLS の表に article_ro へ効く SELECT policy が無ければ例外」＋読ませない列・表の検査
--
-- 適用前に claude_ro で確かめる（schema-snapshot.json は 2026-10-27 の写しで、SQL Editor 直の変更は写しに出ない）:
--   SELECT to_regrole('article_ro');  -- NULL であること
--   SELECT c.relname, c.relrowsecurity, (SELECT array_agg(pol.polname || ':' || pol.polroles::text) FROM pg_policy pol WHERE pol.polrelid = c.oid) AS pols
--     FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r','p') ORDER BY 1;
--   → GRANT する表がすべて存在すること（無い表があると GRANT が失敗して全体が戻る）
--
-- 適用後: article_ro で繋ぎ（鍵は ro-setup.js を article_ro に対応させた後）、各表で SELECT EXISTS (SELECT 1 FROM t) を回して
--   claude_ro と比べる。claude_ro だけ true の表は policy の抜け。
--
-- 戻し方（1トランザクションなので途中で落ちれば全体が戻る。適用の後は下）:
-- ROLLBACK-BEGIN
-- DROP OWNED BY article_ro;
-- DROP ROLE article_ro;
-- ROLLBACK-END
--
-- 表を DROP して作り直すマイグレーションは article_ro の GRANT と policy を消す。作り直したら付け直す。
-- 列単位の GRANT の表（outer_alert_daily・race_pit_comments・race_pit_reports）は SELECT * が権限のエラーで止まる。列を名指しする。
BEGIN;
SET LOCAL lock_timeout = '5s';  -- CREATE POLICY は表のロックを取るはず（未検証）。cron の少ない時間に当てる

CREATE ROLE article_ro LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 1;
ALTER ROLE article_ro SET statement_timeout = '30s';
ALTER ROLE article_ro SET idle_in_transaction_session_timeout = '60s';
ALTER ROLE article_ro SET default_transaction_read_only = on;
GRANT USAGE ON SCHEMA public TO article_ro;

-- A. policy が TO PUBLIC で article_ro にも効く表 (18)
GRANT SELECT ON public.races TO article_ro;
GRANT SELECT ON public.race_entries TO article_ro;
GRANT SELECT ON public.race_results TO article_ro;
GRANT SELECT ON public.prediction_odds TO article_ro;
GRANT SELECT ON public.racer_profiles TO article_ro;
GRANT SELECT ON public.racer_grade_cache TO article_ro;
GRANT SELECT ON public.venues TO article_ro;
GRANT SELECT ON public.venue_grade_boat_stats TO article_ro;
GRANT SELECT ON public.outcome_distribution TO article_ro;
GRANT SELECT ON public.race_outcome_frequencies TO article_ro;
GRANT SELECT ON public.nige_outcome_distribution TO article_ro;
GRANT SELECT ON public.top_start_stats TO article_ro;
GRANT SELECT ON public.winning_technique_stats TO article_ro;
GRANT SELECT ON public.losing_technique_stats TO article_ro;
GRANT SELECT ON public.exhibition_time_top_stats TO article_ro;
GRANT SELECT ON public.accuracy_cache TO article_ro;
GRANT SELECT ON public.race_history_cache TO article_ro;
GRANT SELECT ON public.predictions TO article_ro;

-- B. policy が anon・authenticated 向けだけ、または無い表 (58): GRANT と article_ro 専用の policy
GRANT SELECT ON public.race_payouts TO article_ro;
GRANT SELECT ON public.race_series TO article_ro;
GRANT SELECT ON public.race_start_timings TO article_ro;
GRANT SELECT ON public.race_conditions TO article_ro;
GRANT SELECT ON public.exhibition_data TO article_ro;
GRANT SELECT ON public.race_original_exhibition TO article_ro;
GRANT SELECT ON public.race_original_exhibition_values TO article_ro;
GRANT SELECT ON public.race_odds TO article_ro;
GRANT SELECT ON public.race_odds_final TO article_ro;
GRANT SELECT ON public.racer_period_stats TO article_ro;
GRANT SELECT ON public.racer_course_technique_stats TO article_ro;
GRANT SELECT ON public.racer_aggregated_stats TO article_ro;
GRANT SELECT ON public.racer_series_points TO article_ro;
GRANT SELECT ON public.venue_course_technique_baseline TO article_ro;
GRANT SELECT ON public.venue_motor_stats TO article_ro;
GRANT SELECT ON public.venue_motor_start_dates TO article_ro;
GRANT SELECT ON public.venue_technique_period_stats TO article_ro;
GRANT SELECT ON public.motor_pretest_stats TO article_ro;
GRANT SELECT ON public.nige_second_by_course TO article_ro;
GRANT SELECT ON public.st_course_baseline TO article_ro;
GRANT SELECT ON public.morning_digest_days TO article_ro;
GRANT SELECT ON public.morning_digest_rows TO article_ro;
GRANT SELECT ON public.analogy_models TO article_ro;
GRANT SELECT ON public.analogy_contribution_profiles TO article_ro;
GRANT SELECT ON public.analogy_v16_snapshots TO article_ro;
GRANT SELECT ON public.race_special_notes TO article_ro;
GRANT SELECT ON public.kb_archive_races TO article_ro;
GRANT SELECT ON public.kb_archive_boats TO article_ro;
GRANT SELECT ON public.kb_archive_venue_days TO article_ro;
GRANT SELECT ON public.venue_entry_course_stats TO article_ro;
GRANT SELECT ON public.in_caution_gap_band_daily TO article_ro;
GRANT SELECT ON public.racer_venue_stats TO article_ro;
GRANT SELECT ON public.racer_term_stats TO article_ro;
GRANT SELECT ON public.racer_course_stats TO article_ro;
GRANT SELECT ON public.racer_championships TO article_ro;
GRANT SELECT ON public.racer_career_meta TO article_ro;
GRANT SELECT ON public.racer_series_points_daily TO article_ro;
GRANT SELECT ON public.racer_boat_return_baseline TO article_ro;
GRANT SELECT ON public.popularity_finish_distribution TO article_ro;
GRANT SELECT ON public.tide_station_daily TO article_ro;
GRANT SELECT ON public.racer_series_points_by_table TO article_ro;
GRANT SELECT ON public.slit_course_daily TO article_ro;
GRANT SELECT ON public.slit_course_days TO article_ro;
GRANT SELECT ON public.outer_alert_predictions TO article_ro;
GRANT SELECT ON public.rookie_daily TO article_ro;
GRANT SELECT ON public.rookie_milestones TO article_ro;
GRANT SELECT ON public.course_daily_counts TO article_ro;
GRANT SELECT ON public.waku_nari_daily_counts TO article_ro;
GRANT SELECT ON public.comment_rank_venue_flags TO article_ro;
GRANT SELECT ON public.racer_st_ranking TO article_ro;
GRANT SELECT ON public.racer_recent_form TO article_ro;
GRANT SELECT ON public.eve_race_deadlines TO article_ro;
GRANT SELECT ON public.kb_archive_extra TO article_ro;
GRANT SELECT ON public.racer_sex TO article_ro;
GRANT SELECT ON public.race_result_weather TO article_ro;
GRANT SELECT ON public.race_facts TO article_ro;
GRANT SELECT ON public.run_facts TO article_ro;
-- outer_alert_daily は列を絞る。calib は /holmes（非公開）の較正なので外す
GRANT SELECT (race_date, boats, alerts, rookie_day, rookie_monthly_avg, generated_at) ON public.outer_alert_daily TO article_ro;

CREATE POLICY article_ro_read ON public.race_payouts FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.race_series FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.race_start_timings FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.race_conditions FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.exhibition_data FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.race_original_exhibition FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.race_original_exhibition_values FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.race_odds FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.race_odds_final FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_period_stats FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_course_technique_stats FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_aggregated_stats FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_series_points FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.venue_course_technique_baseline FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.venue_motor_stats FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.venue_motor_start_dates FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.venue_technique_period_stats FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.motor_pretest_stats FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.nige_second_by_course FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.st_course_baseline FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.morning_digest_days FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.morning_digest_rows FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.analogy_models FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.analogy_contribution_profiles FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.analogy_v16_snapshots FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.race_special_notes FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.kb_archive_races FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.kb_archive_boats FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.kb_archive_venue_days FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.venue_entry_course_stats FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.in_caution_gap_band_daily FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_venue_stats FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_term_stats FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_course_stats FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_championships FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_career_meta FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_series_points_daily FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_boat_return_baseline FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.popularity_finish_distribution FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.tide_station_daily FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_series_points_by_table FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.slit_course_daily FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.slit_course_days FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.outer_alert_predictions FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.rookie_daily FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.rookie_milestones FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.course_daily_counts FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.waku_nari_daily_counts FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.comment_rank_venue_flags FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_st_ranking FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_recent_form FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.eve_race_deadlines FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.kb_archive_extra FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.racer_sex FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.race_result_weather FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.race_facts FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.run_facts FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.outer_alert_daily FOR SELECT TO article_ro USING (true);

-- C. 場の談話の表（オーナー決定 2026-12-18「記事の書き手に読ませる」）: 列を絞って GRANT。本文・記者名・内部の列は外す
-- 確認済み（claude_ro で読んだ 2026-12-18 14時台）: 2表とも RLS 有効で policy は *_public_read の1本ずつ（TO anon, authenticated）。PUBLIC 向けは無いので、下の article_ro_read は重複でなく必要
GRANT SELECT (race_id, boat_number, racer_id, confidence_stars, previous_race_number, created_at) ON public.race_pit_comments TO article_ro; -- comment_text は外す
GRANT SELECT (race_id, status, target_from, target_to, comment_count, created_at, updated_at) ON public.race_pit_reports TO article_ro; -- reporter_name・raw_storage_path・content_hash・parser_version は外す
CREATE POLICY article_ro_read ON public.race_pit_comments FOR SELECT TO article_ro USING (true);
CREATE POLICY article_ro_read ON public.race_pit_reports FOR SELECT TO article_ro USING (true);

DO $$
DECLARE
  bad text;
BEGIN
  -- 166 と同じ検査を article_ro に置き換えた物
  SELECT string_agg(format('%s(%s)', c.oid::regclass, p.priv), ', ') INTO bad
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) AS p(priv)
  WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
    AND has_schema_privilege('article_ro', n.oid, 'USAGE')
    AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
    AND CASE WHEN p.priv IN ('INSERT', 'UPDATE', 'REFERENCES')
      THEN has_any_column_privilege('article_ro', c.oid, p.priv)
      ELSE has_table_privilege('article_ro', c.oid, p.priv) END;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'article_ro: 表に書き込める: %', bad;
  END IF;

  SELECT string_agg(c.oid::regclass::text, ', ') INTO bad
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
    AND has_schema_privilege('article_ro', n.oid, 'USAGE')
    AND c.relkind = 'S'
    AND (has_sequence_privilege('article_ro', c.oid, 'UPDATE') OR has_sequence_privilege('article_ro', c.oid, 'USAGE'));
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'article_ro: シーケンスを進められる: %', bad;
  END IF;

  SELECT string_agg(format('%s（所有者 %s）', p.oid::regprocedure, pg_get_userbyid(p.proowner)), ', ') INTO bad
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
    AND has_schema_privilege('article_ro', n.oid, 'USAGE')
    AND p.prosecdef
    AND has_function_privilege('article_ro', p.oid, 'EXECUTE');
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'article_ro: SECURITY DEFINER 関数を呼べる（PUBLIC の EXECUTE を外し、要るロールに GRANT し直す）: %', bad;
  END IF;

  SELECT string_agg(nspname, ', ') INTO bad
  FROM pg_namespace
  WHERE has_schema_privilege('article_ro', oid, 'CREATE')
    AND nspname NOT LIKE 'pg_temp%' AND nspname NOT LIKE 'pg_toast_temp%';
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'article_ro: CREATE できるスキーマがある: %', bad;
  END IF;

  SELECT string_agg(split_part(cfg, '=', 1), ', ') INTO bad
  FROM pg_db_role_setting s
  CROSS JOIN unnest(s.setconfig) AS cfg
  WHERE (s.setdatabase = 0 OR s.setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database()))
    AND (s.setrole = 0 OR s.setrole = 'article_ro'::regrole)
    AND lower(split_part(cfg, '=', 1)) ~ '(jwt|secret|key|password|token)'
    AND lower(split_part(cfg, '=', 1)) <> ALL (ARRAY['app.settings.jwt_exp']);
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'article_ro: current_setting で読める設定に秘密らしい名前がある（名前だけを出す）: %', bad;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_auth_members WHERE member = 'article_ro'::regrole) THEN
    RAISE EXCEPTION 'article_ro: 他のロールのメンバーになっている';
  END IF;

  -- 読める表は一覧の表だけ（public の表・ビューで SELECT できる物の数が、この SQL の GRANT の表と一致する）
  SELECT string_agg(c.oid::regclass::text, ', ') INTO bad
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relrowsecurity
    AND has_any_column_privilege('article_ro', c.oid, 'SELECT')
    AND NOT EXISTS (
      SELECT 1 FROM pg_policy pol
      WHERE pol.polrelid = c.oid AND pol.polcmd IN ('r', '*') AND pol.polpermissive
        AND (0 = ANY (pol.polroles) OR 'article_ro'::regrole::oid = ANY (pol.polroles)));
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'article_ro: RLS の表に article_ro へ効く SELECT policy が無い（0行に化ける）: %', bad;
  END IF;

  IF has_any_column_privilege('article_ro', 'public.sns_oauth_tokens', 'SELECT')
     OR has_any_column_privilege('article_ro', 'public.site_feedback', 'SELECT')
     OR has_any_column_privilege('article_ro', 'public.analogy_feedback', 'SELECT') THEN
    RAISE EXCEPTION 'article_ro: 読ませない表（鍵・利用者の入力）を読める';
  END IF;
  IF has_column_privilege('article_ro', 'public.race_pit_comments', 'comment_text', 'SELECT')
     OR has_column_privilege('article_ro', 'public.race_pit_reports', 'reporter_name', 'SELECT')
     OR has_any_column_privilege('article_ro', 'public.racer_news', 'SELECT') THEN
    RAISE EXCEPTION 'article_ro: 他人の文章（談話の本文・記者名・選手ニュース）を読める';
  END IF;
  IF has_column_privilege('article_ro', 'public.outer_alert_daily', 'calib', 'SELECT') THEN
    RAISE EXCEPTION 'article_ro: outer_alert_daily.calib を読める';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'article_ro' AND NOT rolbypassrls AND NOT rolsuper AND NOT rolcreaterole
      AND NOT rolcreatedb AND NOT rolreplication AND rolconnlimit = 1
  ) THEN
    RAISE EXCEPTION 'article_ro: 属性が想定と違う（NOBYPASSRLS・CONNECTION LIMIT 1 を確かめる）';
  END IF;
END $$;

COMMIT;
