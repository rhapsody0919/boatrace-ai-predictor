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
--
-- プライバシーポリシーとの関係: src/components/privacy/PrivacySectionsA.jsx は「ご意見・ご要望は運営者だけが読みます」と書く。
--   審査（system-architect）はポリシーの改定を先に出すよう求めたが、オーナーが 2026-12-15 に「直さなくて良い」と決めた。
--   ポリシーは変えずに当てる（運営者の分析の道具として Claude が読む扱い）。
--
-- 読み方の決まり（ADR-0096 の 2026-12-15 の追記と同じ）:
--   読むのはマーケの取りまとめの週1回の点検だけ。SNS の発信のセッションは読まない（権限の上では読めるので運用で守る）。
--   選ぶ列は id, created_at, kind, rating, page_type, lang, comment。client_key は連投の制限のための列なので選ばない。
--   原文と要約は公開の repo・PR・Linear・コミット・SNS の題材に出さず、~/.config/ryujin/private/<話題>/ に置く。
--   外へ出すのは要約と件数だけ。少ない件数の具体の引用で書いた人が分かる形にしない。名前・連絡先らしい文字は要約の段で落とす。
--
-- 再適用の注意: 208 は claude_ro から REVOKE ALL するので、237 の後に 208 を当て直すと黙って読めなくなる。
--   208 を当て直したら 237 も当て直す（db-apply は適用済みのファイルでも警告だけで止めない）。
--
-- 適用前の確認（読み取り。claude_ro）:
--   SELECT to_regclass('public.site_feedback'), to_regrole('claude_ro'),
--          has_table_privilege('claude_ro', 'public.site_feedback', 'SELECT');
--   → site_feedback, claude_ro, false（208 が当たっていて、まだ読めないこと）
--
-- 適用後の確認（読み取り）:
--   SELECT has_table_privilege('claude_ro', 'public.site_feedback', 'SELECT'),
--          has_table_privilege('claude_ro', 'public.site_feedback', 'INSERT'),
--          has_table_privilege('claude_ro', 'public.site_feedback', 'UPDATE'),
--          has_table_privilege('claude_ro', 'public.site_feedback', 'DELETE'),
--          has_function_privilege('claude_ro', 'public.site_feedback_guard()', 'EXECUTE'),
--          has_table_privilege('anon', 'public.site_feedback', 'SELECT');
--   → true, false, false, false, false, false
--   SELECT rolbypassrls FROM pg_roles WHERE rolname = 'claude_ro';  → true（無いと RLS で0行がエラーなしに返る）
--   claude_ro で数えた count(*) が、オーナーが SQL Editor（service_role）で数えた件数と一致すること
--
-- 戻し方: 末尾の ROLLBACK-BEGIN〜ROLLBACK-END（208 の状態へ。行は消えない）。
--   権限を戻しても、私的な置き場へ移した要約は消えない（要るなら手で消す）。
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
