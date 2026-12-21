-- 234: コメント順位（AI）の場ごとの公開の可否の表 comment_rank_venue_flags（設計: docs/design/comment-ashi-rank/daily-llm-rank.md・db-draft.md の段1、system-architect の審査 2026-12-13 済み。ADR-0067・ADR-0066 の追記（2026-12-13））。
-- 経緯: AGENTS.md の安全の3「作り手はマイグレーションを作らない」の例外。オーナーが 2026-12-13 に窓口経由で「場の可否の表のマイグレーションの PR を作る」を承認した（原文「よい」）。適用はオーナーの db-apply。
-- 変更: 表1つを足し、徳山（18）・三国（10）の2行を入れるだけ。既存の表・関数は変えない（expand。出ている古い版のコードと両立）。
--   冪等（IF NOT EXISTS・ON CONFLICT DO NOTHING。ポリシーは DROP POLICY IF EXISTS の後に作る）。原文・順位の表は後の段のマイグレーション。
-- 用途: 原文・順位の表の匿名の読みのポリシーがこの表を EXISTS で見る。止めるのは UPDATE の1行（デプロイを待たない）:
--   UPDATE public.comment_rank_venue_flags SET show_rank = false, updated_at = now() WHERE venue_code = 18;
-- 権限: anon・authenticated は SELECT だけ。service_role は SELECT・INSERT・UPDATE・DELETE。関数は作らない。
-- 止めるのは UPDATE。DELETE は使わない（行を消すと、再適用の ON CONFLICT DO NOTHING が true で入れ直す）。
-- 戻し: DROP TABLE IF EXISTS public.comment_rank_venue_flags;（原文・順位の表のポリシーがこの表を見るようになった後は、それらを先に落とす）

-- 適用の順: ADR-0067 の追記（#4864）と ADR-0066 の追記（#4865）がマージされた後に当てる。
-- 適用前の確認（読み取りだけ）:
--   SELECT to_regclass('public.comment_rank_venue_flags');  -- NULL
--   SELECT format_type(atttypid, atttypmod) FROM pg_attribute WHERE attrelid = 'public.races'::regclass AND attname = 'venue_code';  -- smallint
-- 適用後の確認:
--   SELECT relrowsecurity FROM pg_class WHERE oid = 'public.comment_rank_venue_flags'::regclass;  -- t
--   SELECT policyname, cmd, roles FROM pg_policies WHERE tablename = 'comment_rank_venue_flags';  -- SELECT の1本、{anon,authenticated}
--   SELECT has_table_privilege('anon', 'public.comment_rank_venue_flags', 'INSERT'), has_table_privilege('anon', 'public.comment_rank_venue_flags', 'SELECT');  -- f, t
--   SELECT * FROM public.comment_rank_venue_flags ORDER BY 1;  -- 10 と 18 の2行、show_raw・show_rank とも t
BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.comment_rank_venue_flags (
  venue_code  SMALLINT    PRIMARY KEY CHECK (venue_code BETWEEN 1 AND 24),
  show_raw    BOOLEAN     NOT NULL DEFAULT false,
  show_rank   BOOLEAN     NOT NULL DEFAULT false,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.comment_rank_venue_flags IS 'コメント順位（AI）の場ごとの公開の可否。原文・順位の表の匿名の読みのポリシーが EXISTS で見る（234）';
ALTER TABLE public.comment_rank_venue_flags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS comment_rank_venue_flags_read ON public.comment_rank_venue_flags;
CREATE POLICY comment_rank_venue_flags_read ON public.comment_rank_venue_flags FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.comment_rank_venue_flags FROM anon, authenticated;
GRANT SELECT ON public.comment_rank_venue_flags TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.comment_rank_venue_flags TO service_role;

INSERT INTO public.comment_rank_venue_flags (venue_code, show_raw, show_rank)
VALUES (18, true, true), (10, true, true)
ON CONFLICT (venue_code) DO NOTHING;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.comment_rank_venue_flags WHERE venue_code IN (18, 10)) <> 2 THEN
    RAISE EXCEPTION 'comment_rank_venue_flags: 徳山（18）・三国（10）の2行がそろわない';
  END IF;
END $$;

COMMIT;
