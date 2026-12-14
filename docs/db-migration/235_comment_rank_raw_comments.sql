-- 235: コメント順位（AI）の原文の表 comment_rank_raw_comments（設計: docs/design/comment-ashi-rank/daily-llm-rank.md §3 段1・db-draft.md の段1「原文の表」、system-architect の審査 2026-12-14 の P1 1・P2 5 を直した案。ADR-0067 の追記（2026-12-13））。
-- 経緯: AGENTS.md の安全の3「作り手はマイグレーションを作らない」の例外。オーナーが 2026-12-14 に窓口経由で「原文の表のマイグレーションの PR を作ってよい」を承認した（原文「全部推奨どおり」）。適用はオーナーの db-apply。
-- 公開の関門: 234 で徳山・三国の show_raw が true なので、この表を当てた時点で、取得のジョブ（comment_rank_raw）が live で書いた原文が匿名から読める。
--   匿名が読める期間は全期間（オーナー 2026-12-14「今は全期間、問題が出たら絞る」）。
-- 変更: 表1つを足すだけ。既存の表・関数は変えない（expand。出ている古い版のコードと両立）。冪等（IF NOT EXISTS。ポリシーは DROP POLICY IF EXISTS の後に作る）。
-- 中身: 場の公式サイトの選手コメントの文だけを版で積む。徳山のモーター評価の印・三国の記者の評価（◎〇△×）の列は持たない（ADR-0067 の追記: 記者の印は出さない）。
--   鍵は 場・選手・文の日付・文の sha256。今の最新は、鍵（場・選手・文の日付）ごとに became_latest_at が最大の行（同じ時刻は UNIQUE で弾く）。
--   sha256 と本文の一致は check で DB が保証する（書き手はパーサーの decode の後の文の UTF-8 で計算）。
-- 権限: anon・authenticated は SELECT だけ（場の可否の表の show_raw の場だけ）。service_role は SELECT・INSERT と、became_latest_at の UPDATE だけ
--   （first_seen_at・本文・URL は書き換えられない。DELETE は渡さない＝ADR-0067 の追記「保存した行は消さない」）。関数は作らない。
-- 止め方: 場ごとは UPDATE public.comment_rank_venue_flags SET show_raw = false, updated_at = now() WHERE venue_code = <場>;（デプロイを待たない）
--   全場は REVOKE SELECT ON public.comment_rank_venue_flags FROM anon, authenticated;（原文の読みが権限エラーになり、止まる側に倒れる）。取得はジョブの mode を off
-- 戻し: DROP TABLE IF EXISTS public.comment_rank_raw_comments;（234 の表より先に。依存は RLS の式だけで外部キーは無い）
--   DROP は live の前（0行）だけ。live の後は上の止め方で止め、DROP しない（ADR-0067 の追記「保存した行は消さない」）

-- 適用の順: 234 の後（適用済み、2026-12-14）。取得のジョブの live は、この表の適用の後にオーナーが mode を切り替える。
-- 適用前の確認（読み取りだけ）:
--   SELECT to_regclass('public.comment_rank_raw_comments');  -- NULL
--   SELECT venue_code, show_raw FROM public.comment_rank_venue_flags ORDER BY 1;  -- 10 t・18 t
-- 適用後の確認:
--   SELECT relrowsecurity FROM pg_class WHERE oid = 'public.comment_rank_raw_comments'::regclass;  -- t
--   SELECT policyname, cmd, roles FROM pg_policies WHERE tablename = 'comment_rank_raw_comments';  -- SELECT の1本、{anon,authenticated}
--   SELECT has_table_privilege('anon', 'public.comment_rank_raw_comments', 'INSERT'), has_table_privilege('anon', 'public.comment_rank_raw_comments', 'SELECT');  -- f, t
--   SELECT has_column_privilege('service_role', 'public.comment_rank_raw_comments', 'first_seen_at', 'UPDATE'), has_column_privilege('service_role', 'public.comment_rank_raw_comments', 'became_latest_at', 'UPDATE'), has_table_privilege('service_role', 'public.comment_rank_raw_comments', 'DELETE');  -- f, t, f
--   SELECT has_table_privilege('service_role', 'public.comment_rank_raw_comments', 'TRUNCATE'), has_table_privilege('service_role', 'public.comment_rank_raw_comments', 'UPDATE'), has_column_privilege('service_role', 'public.comment_rank_raw_comments', 'comment_text', 'UPDATE'), has_table_privilege('service_role', 'public.comment_rank_raw_comments', 'INSERT');  -- f, f, f, t（既定の権限の ALL が剥がれた）
--   anon で /rest/v1/comment_rank_raw_comments?select=*&limit=1 が 200 と []（live の前）
--   advisor の security に新しい警告が無いこと
BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.comment_rank_raw_comments (
  venue_code        SMALLINT    NOT NULL CHECK (venue_code IN (10, 18)),
  racer_id          INTEGER     NOT NULL CHECK (racer_id BETWEEN 1000 AND 9999),
  comment_date      DATE        NOT NULL,
  text_sha256       TEXT        NOT NULL,
  comment_text      TEXT        NOT NULL CHECK (char_length(comment_text) BETWEEN 1 AND 1000),
  source_url        TEXT        NOT NULL,
  first_seen_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  became_latest_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (venue_code, racer_id, comment_date, text_sha256),
  UNIQUE (venue_code, racer_id, comment_date, became_latest_at),
  CHECK (text_sha256 = encode(sha256(convert_to(comment_text, 'UTF8')), 'hex')),
  CHECK ((venue_code = 18 AND source_url LIKE 'https://www.boatrace-tokuyama.jp/modules/yosou/%')
      OR (venue_code = 10 AND source_url LIKE 'https://www.boatrace-mikuni.jp/modules/yosou/%'))
);
COMMENT ON TABLE public.comment_rank_raw_comments IS 'コメント順位（AI）の原文。場の公式サイトの選手コメントを版で積む。匿名は場の可否の show_raw の場だけ読める（ADR-0067 の追記 2026-12-13、235）';

ALTER TABLE public.comment_rank_raw_comments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS comment_rank_raw_comments_read ON public.comment_rank_raw_comments;
CREATE POLICY comment_rank_raw_comments_read ON public.comment_rank_raw_comments
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.comment_rank_venue_flags f
                 WHERE f.venue_code = comment_rank_raw_comments.venue_code AND f.show_raw));
REVOKE ALL ON public.comment_rank_raw_comments FROM anon, authenticated, service_role;
GRANT SELECT ON public.comment_rank_raw_comments TO anon, authenticated;
GRANT SELECT, INSERT ON public.comment_rank_raw_comments TO service_role;
GRANT UPDATE (became_latest_at) ON public.comment_rank_raw_comments TO service_role;

COMMIT;
