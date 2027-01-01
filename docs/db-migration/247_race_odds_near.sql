-- 247: 締切2分前と1分前の3連単オッズをためる表 race_odds_near
-- 経緯: AGENTS.md の安全の3「作り手はマイグレーションを作らない」の例外。オーナーが 2027-01-01 に窓口の会話で
--   「締切2分前と1分前のオッズのために、DBに表を足す変更のファイルと、毎分起動する設定のファイルを作ってよい」と答えた。
--   適用と取得の開始（mode を live に）は別の承認。
--
-- 背景: race_odds の窓は5分前・締切ちょうどで、締切の直前の値が無い。race_odds に窓を足すと、レースの最新の1行を
--   読む読み手の値が変わるので、別の表にする。
-- 変更: 新しい表を1つ作るだけ。今ある表・関数・権限は変えない。空で作る（行は適用の後に専用の Cron が書く）。
--   書き手: scripts/lib/scrapeJobs/nearOddsHandlers.js（service_role の upsert）。画面は読まない。
--   anon・authenticated には開けない（claude_ro は 166 の既定の SELECT と BYPASSRLS で読める）。
--
-- 適用前の確認（読み取り）:
--   SELECT to_regclass('public.race_odds_near');  -> NULL
--
-- 適用後の確認（読み取り。t,f,f,t,0 になる: RLS・anon の SELECT・authenticated の SELECT・service_role の INSERT・行数）:
--   SELECT concat_ws(',', c.relrowsecurity, has_table_privilege('anon', c.oid, 'select'),
--          has_table_privilege('authenticated', c.oid, 'select'), has_table_privilege('service_role', c.oid, 'insert'),
--          (SELECT count(*) FROM public.race_odds_near))
--     FROM pg_class c WHERE c.oid = 'public.race_odds_near'::regclass;
--
-- 戻し（順番を守る）: scrape_job_state の odds_near を off にする → 表を消す。ためた値は取り直せないので、行があれば先に書き出す。
--   BEGIN; SET LOCAL lock_timeout = '10s'; DROP TABLE IF EXISTS public.race_odds_near; COMMIT;
--
-- 検証: scripts/maintenance/verify-race-odds-near-migration.js（PGlite、本番には接続しない）

SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE IF NOT EXISTS public.race_odds_near (
  race_id             text        NOT NULL CHECK (race_id ~ '^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}$'),
  minutes_before      smallint    NOT NULL CHECK (minutes_before IN (1, 2)),
  -- {"1-2-3": 6.8, …} 出ている艇の全順列（欠場が無ければ120通り）。票0は 0
  trifecta_all        jsonb       NOT NULL CHECK (jsonb_typeof(trifecta_all) = 'object' AND trifecta_all <> '{}'::jsonb),
  official_updated_at time,                 -- 公式の「オッズ更新時間」（JST の時:分）。表示が無ければ NULL
  requested_at        timestamptz NOT NULL,
  captured_at         timestamptz NOT NULL, -- 受け取った時刻。締切より前のものだけを書く
  deadline_at         timestamptz NOT NULL, -- 取得の時点の締切（races.start_time）
  PRIMARY KEY (race_id, minutes_before),
  CHECK (requested_at <= captured_at AND captured_at < deadline_at)
);

COMMENT ON TABLE public.race_odds_near IS
  '締切2分前と1分前の3連単オッズ。書き手は Cron の odds_near。race_odds（最新の1行を読む読み手がある）とは分ける';

ALTER TABLE public.race_odds_near ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.race_odds_near FROM PUBLIC;
REVOKE ALL ON public.race_odds_near FROM anon;
REVOKE ALL ON public.race_odds_near FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.race_odds_near TO service_role;
