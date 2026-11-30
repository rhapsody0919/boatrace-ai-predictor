-- 216: kb_archive_extra のレースの行に、取得したファイルの元の情報の3列を足す（オリジナル展示の過去分 段1。docs/design/past-data-backfill/db-draft.md §3.1）
--
-- 背景: 212 の kb_archive_extra には取得の元の情報が無い。V0 が言えるのは保存から約2か月の間に変わっていないことまでなので、
--   2024 年のファイルが当時の値かを Last-Modified がレースの日の近くかで確かめる。取り直したときに「変わっていない」とも判定できる。
--   オーナー決定（2026-11-30、「db-draft §3.1 を適用して良い」）。審査: system-architect（2026-11-29、段1の審査の P2）。
--
-- 変更: 列を3つ足し（NULL 可、既定なし）、艇の行（boat_number<>0）では3列とも NULL の CHECK を足す。既存の行は全部 NULL なので CHECK を通る。
--   書き手は過去分のジョブ（oritenBackfillIo.js の hasMetaColumns が列の有無を見て、あれば書く）。古い版のコードは列を書かないだけで影響を受けない。
--   列の追加は表の GRANT を変えない（anon・authenticated は 212 のとおり読めない）。
--   ADD CONSTRAINT は IF NOT EXISTS を持てないので、2回目の適用は失敗してトランザクションごと戻る（害は無い）。
--   重い文: ADD CONSTRAINT（db-apply の分類で heavy、オーナーの承認の経路）。NOT VALID は付けない（同じトランザクションで足した列は全部 NULL、
--   ロックも軽くならない。156 と同じ判断）。当てる前に kb_archive_extra の行数を数え、数十万行を超えていたらロックの時間を見積もり直す。
--
-- 適用前の確認（読み取り。claude_ro）:
--   SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='kb_archive_extra'
--     AND column_name IN ('source_last_modified','content_hash','parser_version');
--   -> 0行
--
-- 適用後の確認（読み取りのみ）:
--   上と同じ SELECT -> 3行
--   SELECT conname FROM pg_constraint WHERE conrelid='public.kb_archive_extra'::regclass AND conname='kb_archive_extra_meta_race_row';
--   -> 1行
--   SELECT has_table_privilege('anon','public.kb_archive_extra','select'), has_table_privilege('authenticated','public.kb_archive_extra','select');
--   -> false, false
--
-- 戻し（書いた元の情報は失う。値の列は残る。db-apply で当てるなら頭に
--   `-- db-apply: no-backup kb_archive_extra 元の情報3列だけ、値の列は残る` を付ける。DROP COLUMN は控えの検査に掛かる）:
--   BEGIN; SET LOCAL lock_timeout = '10s';
--   ALTER TABLE public.kb_archive_extra DROP CONSTRAINT IF EXISTS kb_archive_extra_meta_race_row;
--   ALTER TABLE public.kb_archive_extra DROP COLUMN IF EXISTS source_last_modified, DROP COLUMN IF EXISTS content_hash, DROP COLUMN IF EXISTS parser_version;
--   COMMIT;
--
-- 検証: scripts/maintenance の verify-oriten-meta-migration.js（PGlite、本番には接続しない）

SET LOCAL lock_timeout = '10s';

ALTER TABLE public.kb_archive_extra ADD COLUMN IF NOT EXISTS source_last_modified timestamptz;
ALTER TABLE public.kb_archive_extra ADD COLUMN IF NOT EXISTS content_hash text;
ALTER TABLE public.kb_archive_extra ADD COLUMN IF NOT EXISTS parser_version text;
ALTER TABLE public.kb_archive_extra ADD CONSTRAINT kb_archive_extra_meta_race_row
  CHECK (boat_number = 0 OR (source_last_modified IS NULL AND content_hash IS NULL AND parser_version IS NULL));

COMMENT ON COLUMN public.kb_archive_extra.source_last_modified IS '取得したファイルの HTTP Last-Modified（レースの行だけ）。過去のファイルが当時の値かを確かめる材料';
COMMENT ON COLUMN public.kb_archive_extra.content_hash IS '取得したファイルの内容の SHA-256（レースの行だけ）。取り直したときに変わっていないかを見る';
COMMENT ON COLUMN public.kb_archive_extra.parser_version IS '値を読んだパーサーの版（レースの行だけ）';
