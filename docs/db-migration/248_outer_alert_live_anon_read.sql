-- 248: 展示の後の AI 予想（表 outer_alert_live）を、画面（anon）が読めるようにする。読むことだけで、10列とポリシー1本
-- 経緯: AGENTS.md の安全の3「作り手はマイグレーションを作らない」の例外。オーナーが 2027-01-01 に窓口の会話で
--   「展示後の予想を、この画像の形で本番に出してよい。」と答えた。適用は別の承認（Environment）。
-- 設計: docs/design/outer-alert-live-screen/db-draft.md の「SQL の案」のまま。243 のファイルは直さず、表の注釈はここの COMMENT で替える。
-- 変更: anon への列の SELECT と読みのポリシー、表の注釈だけ。行・列・CHECK・ほかの役の権限は変えない。2回当てても同じ。
--   開けない列（cond_top・wx_observed_at・morning_model_version・computed_at）と書き込みは権限の不足（42501）のまま。
--   当てた時点で、画面の旗が切でも REST から読める。過去の行も読める（画面は OUTER_ALERT_LIVE_FROM より前を読まない）。
-- 当てる時: db-draft は「最終レースの後から朝の生成の前まで」。
--
-- 適用前の確認（読み取り。0,0: ポリシーの数・anon が読める列の数）:
--   SELECT concat_ws(',',
--     (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'outer_alert_live'),
--     (SELECT count(*) FROM pg_attribute a WHERE a.attrelid = 'public.outer_alert_live'::regclass AND a.attnum > 0 AND NOT a.attisdropped
--        AND has_column_privilege('anon', a.attrelid, a.attnum, 'select')));
--
-- 適用後の確認（読み取り。10,f,f,f,f,f,t,1: anon が読める列・anon の INSERT・UPDATE・DELETE・authenticated の読み・article_ro の読み・service_role の INSERT・ポリシー）:
--   SELECT concat_ws(',',
--     (SELECT count(*) FROM pg_attribute a WHERE a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
--        AND has_column_privilege('anon', t.oid, a.attnum, 'select')),
--     has_any_column_privilege('anon', t.oid, 'insert'), has_any_column_privilege('anon', t.oid, 'update'),
--     has_table_privilege('anon', t.oid, 'delete'), has_any_column_privilege('authenticated', t.oid, 'select'),
--     has_any_column_privilege('article_ro', t.oid, 'select'), has_table_privilege('service_role', t.oid, 'insert'),
--     (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'outer_alert_live'))
--   FROM (SELECT 'public.outer_alert_live'::regclass::oid AS oid) t;
--
-- 戻し（順番）: (1) 急ぐときはまずポリシーを落とす（anon は0行になる）
--     DROP POLICY IF EXISTS outer_alert_live_anon_read ON public.outer_alert_live;
--   (2) 旗（OUTER_ALERT_LIVE_PUBLIC）を切る PR を出して本番に出す
--   (3) 最後に権限を外す
--     REVOKE SELECT (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_trifecta, x_late, wx_src, live_model_version) ON public.outer_alert_live FROM anon;
--
-- 検証: scripts/maintenance/verify-outer-alert-live-read-migration.js（PGlite、本番には接続しない）

SET LOCAL lock_timeout = '10s';

GRANT SELECT (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_trifecta, x_late, wx_src, live_model_version)
  ON public.outer_alert_live TO anon;

DROP POLICY IF EXISTS outer_alert_live_anon_read ON public.outer_alert_live;
CREATE POLICY outer_alert_live_anon_read ON public.outer_alert_live
  FOR SELECT TO anon USING (true);

COMMENT ON TABLE public.outer_alert_live IS
  '展示の後・締切の前に1回だけ書く出し直し（ADR-0117 と 2026-12-30 の追記）。書き手は専用 Cron の JS。ON CONFLICT DO NOTHING で書いた後は直さない。anon は画面が使う10列だけ読む。新人の3着内（p_top3_rookie）は持たず、朝の行を使う';
