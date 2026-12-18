> 未審査の案。適用の根拠にしない。

# article_ro の SQL の案（db-draft）

設計は `spec.md`、決定は ADR-0120。番号（マイグレーションの `NNN_`）は PR を作る時点の `origin/master` の最大＋1 を、適用する PR で付ける。この案は `docs/db-migration/` に置かない（AGENTS.md 安全の3）。

claude_ro（166）との違い:
- `BYPASSRLS` を付けない。RLS は効いたまま。`predictions` の `is_shadow = false` の絞りが article_ro にも掛かる（これが BYPASSRLS を付けない理由）
- `ALTER DEFAULT PRIVILEGES` を使わない。表は1つずつ GRANT。新しい表は明示の GRANT が入るまで読めない
- `CONNECTION LIMIT 1`
- RLS の付いた表で policy が anon・authenticated 向けだけ、または無い表は、article_ro に0行で返る。58表（と C の談話の2表）に `article_ro_read` の policy を足す（審査の結果、schema-snapshot.json は 2026-10-27・186番までの写しで、187番以降は各マイグレーションで追った。適用の前に claude_ro で `pg_policy` を読み直す）
- 末尾の DO ブロックに「GRANT した表で RLS が有効なのに article_ro に効く SELECT policy が無ければ例外」を足す

## 適用前の確かめ（claude_ro で読むだけ）

```sql
SELECT to_regrole('article_ro');  -- NULL であること
SELECT c.relname, c.relrowsecurity,
  (SELECT array_agg(pol.polname || ':' || pol.polroles::text) FROM pg_policy pol WHERE pol.polrelid = c.oid) AS pols
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r','p') ORDER BY 1;
```

## SQL

```sql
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
  -- 166 と同じ4検査（書き込み・シーケンス・SECURITY DEFINER の EXECUTE・CREATE・設定の秘密らしい名前・メンバー）を article_ro に置き換えて写す。
  -- 以下は article_ro 固有の検査。写しの本文は適用の PR で 166 から機械的に作る。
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
```

## 外した表と理由（審査 2026-12-18）

- `venue_rules`: 賭けのルール（bet_type・expected_recovery）。非公開モデル・賭けの類
- `racer_news_pending`: 自動収集の保留リスト。運用の表
- `comment_rank_raw_comments`: 場の公式の原文。匿名に見せるのは show_raw の場だけ。入れるなら同じ条件の policy が要る
- `outer_alert_daily.calib`: 列だけ外す
- `race_pit_comments` と `race_pit_reports` は C の列だけ入れた（オーナー決定 2026-12-18）。本文（comment_text）の引用は権利の判断が残るので読ませない。件数・星の集計の記事に使う。`racer_news` は外したまま（summary が他人の文章）
- 読めない（案どおり）: 利用者の入力、growth_*・sns_*、非公開モデル・賭け、運用の表

## 適用の後の確かめ

- `has_table_privilege('article_ro', …)` が上の表で true、外した表で false
- article_ro で繋ぎ、各表で `SELECT EXISTS (SELECT 1 FROM t)` を回し claude_ro と比べる。claude_ro だけ true の表は policy の抜け
- 失敗時の戻し: 1トランザクションなので途中で落ちれば全体が戻る。適用の後の戻しは `REASSIGN OWNED`・`DROP OWNED BY article_ro; DROP ROLE article_ro;`（GRANT と、TO article_ro の policy が一緒に消える）

## 使い方の注意（書き手の決まりへ）

- 列単位の GRANT の表（outer_alert_daily）は `SELECT *` が権限のエラーで止まる。列を名指しする
- `popularity_finish_distribution`・`racer_boat_return_baseline` は窓の全体で数えている。窓の中の過去のレースの「事前の見立て」に使わない（ADR-0111 決定3・ADR-0115 決定3）
- 表を DROP して作り直すマイグレーションは article_ro の GRANT と policy を消す。作り直したら付け直す
