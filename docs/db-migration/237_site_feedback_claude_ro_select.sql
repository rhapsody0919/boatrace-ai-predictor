-- 237: サイト全体のご意見ボックス site_feedback を、Claude の読み取り用のロール claude_ro に読ませる
--
-- ⚠️ 本番へ未適用。適用はオーナーが db-apply ワークフローで行う。
--
-- 背景:
--   208 は「自由記述に名前・連絡先が書かれうる」ので claude_ro から外した（オーナー 2026-11-23）。
--   オーナーが 2026-12-15 に「ご意見ボックスは全部読ませる」と決め直した。届いた声を、ユーザーの疑問に
--   沿ったアウトプットを出せているかの評価の輪（マーケの取りまとめの週1回の点検）に入れるため。
--   件数だけの集計ビューでなく、全行・全列の読み取りを選んだ（同じ日のオーナーの選択）。
--   龍神ソナーの声 analogy_feedback は 166 の既定の権限で既に読めるので、この表だけを足す。
--
-- 権限:
--   claude_ro に SELECT だけを与える。INSERT・UPDATE・DELETE と、連投の制限の関数 site_feedback_guard() の
--   EXECUTE は与えない。claude_ro は BYPASSRLS（166）なので、RLS のポリシーを足さずに全行を読める。
--   claude_ro は default_transaction_read_only = on・接続2本まで（166）。anon・authenticated の権限は変えない。
--   読んだ自由記述の原文は、公開の repo・PR・ログに書き写さない（要約と件数だけ。個人の名前・連絡先は書かない）。
--
-- 適用前の確認（読み取り。claude_ro）:
--   SELECT to_regclass('public.site_feedback'), to_regrole('claude_ro');
--   → site_feedback, claude_ro（208 が当たっていること）
--
-- 適用後の確認（読み取り）:
--   SELECT has_table_privilege('claude_ro', 'public.site_feedback', 'SELECT'),
--          has_table_privilege('claude_ro', 'public.site_feedback', 'INSERT'),
--          has_table_privilege('claude_ro', 'public.site_feedback', 'UPDATE'),
--          has_table_privilege('claude_ro', 'public.site_feedback', 'DELETE'),
--          has_function_privilege('claude_ro', 'public.site_feedback_guard()', 'EXECUTE'),
--          has_table_privilege('anon', 'public.site_feedback', 'SELECT');
--   → true, false, false, false, false, false
--   claude_ro で: SELECT count(*) FROM public.site_feedback;  → エラーにならず件数が返る
--
-- 戻し方: 末尾の ROLLBACK-BEGIN〜ROLLBACK-END（208 の状態へ。行は消えない）
--
-- 検証: scripts/maintenance の verify-site-feedback-claude-ro-select.js（PGlite、本番には接続しない）

BEGIN;

GRANT SELECT ON public.site_feedback TO claude_ro;

COMMENT ON TABLE public.site_feedback IS
  'サイト全体のご意見ボックス。匿名・anon は INSERT のみ、claude_ro は SELECT のみ（237）。docs/db-migration/208_site_feedback.sql';

COMMIT;

-- 戻し方（オーナーが実行する。行は消えない）:
-- ROLLBACK-BEGIN
-- BEGIN;
-- REVOKE ALL ON public.site_feedback FROM claude_ro;
-- COMMENT ON TABLE public.site_feedback IS
--   'サイト全体のご意見ボックス。匿名・anon は INSERT のみ、claude_ro は読めない。docs/db-migration/208_site_feedback.sql';
-- COMMIT;
-- ROLLBACK-END
