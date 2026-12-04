-- 225: 得点率一覧の複数の表（グランプリのトライアル2nd・1st・シリーズ戦、チャレンジカップの男女）を表ごとに持つ表を足す
--   （docs/design/pointrank-multi-tables/db-draft.md §2 の案 C）
--
-- 背景: 公式の得点率一覧（pointrank）は、グランプリでは表が3枚あり、同じ選手が2枚に載る。取り込みは表を全部まとめて
--   racer_series_points（064、UNIQUE (venue_code, meet_start_date, racer_id)）に upsert するので、同じキーが1文に2つ入り
--   21000 で文ごと落ち、ほかの会場も書けない（手元の PGlite で再現、2026-12-04）。グランプリ（大村 12/15〜20）の前に、
--   取り込みの手当て（1人1行に絞る、scripts/lib）と、表ごとの成績を別に持つこの表を足す。オーナー決定（2026-12-04、窓口の会話
--   「3つとも推奨どおりで良い」）。案の審査: system-architect（2026-12-04、案 C を推奨）。
--
-- 変更: 表を1つ足すだけ（CREATE TABLE IF NOT EXISTS・RLS・ポリシー・REVOKE・GRANT）。既存の表・関数は変えない。冪等。
--   racer_series_points は今のキーで1人1行のまま（古い版の書き手・読み手は影響を受けない）。
--   書き手（scripts/lib の point_rank）・読み手（グランプリの特集の得点率の順位）はまだ無い。書くのは表が2枚以上ある節だけ。
--   権限の書き方は 192（racer_series_points_daily）にそろえた。
--
-- 適用前の確認（読み取り。claude_ro）:
--   SELECT to_regclass('public.racer_series_points_by_table');
--   -> NULL（表が既にあれば CREATE TABLE IF NOT EXISTS は黙って何もしないので、当てずに中身と制約を見比べる）
--
-- 適用後の確認（読み取りのみ）:
--   SELECT relrowsecurity FROM pg_class WHERE oid = 'public.racer_series_points_by_table'::regclass;
--   -> true
--   SELECT has_table_privilege('anon', 'public.racer_series_points_by_table', 'select'),
--          has_any_column_privilege('anon', 'public.racer_series_points_by_table', 'insert'),
--          has_table_privilege('service_role', 'public.racer_series_points_by_table', 'insert'),
--          has_table_privilege('claude_ro', 'public.racer_series_points_by_table', 'select');
--   -> true, false, true, true
--   SELECT policyname FROM pg_policies WHERE tablename = 'racer_series_points_by_table';
--   -> racer_series_points_by_table_public_read の1行
--
-- 戻し（書き手を戻した後。書き手は表が無ければ飛ばす。失うのはこの表の行だけ）:
--   BEGIN; SET LOCAL lock_timeout = '10s'; DROP TABLE IF EXISTS public.racer_series_points_by_table; COMMIT;
--
-- 検証: scripts/maintenance の verify-series-points-by-table-migration.js（PGlite、本番には接続しない）

SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.racer_series_points_by_table (
  venue_code      SMALLINT NOT NULL CHECK (venue_code BETWEEN 1 AND 24),
  meet_start_date DATE     NOT NULL,
  table_label     TEXT     NOT NULL CHECK (table_label <> ''),  -- span.title9_mainLabel の文字のまま（全角の「２nd」等、年で変わりうる）
  table_order     SMALLINT NOT NULL CHECK (table_order >= 1),   -- ページの上からの順。並べ・優先はこちらで決める
  racer_id        INTEGER  NOT NULL,
  race_grade      VARCHAR(10),
  player_name     VARCHAR(50),
  grade           VARCHAR(5),
  rank            SMALLINT,                                     -- 公式の順位（同率は同じ番号）
  score_rate      NUMERIC(4,2),
  placements      TEXT,
  total_points    SMALLINT,
  penalty_points  SMALLINT,
  remarks         VARCHAR(30),
  next_race_1     SMALLINT CHECK (next_race_1 BETWEEN 1 AND 12),
  next_race_2     SMALLINT CHECK (next_race_2 BETWEEN 1 AND 12),
  next_series_day SMALLINT CHECK (next_series_day BETWEEN 1 AND 9),
  scraped_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (venue_code, meet_start_date, table_label, racer_id)
);

COMMENT ON TABLE public.racer_series_points_by_table IS
  '公式の得点率一覧（pointrank）で表が2枚以上ある節（グランプリのトライアル2nd・1st・シリーズ戦等）の、表ごとの成績。racer_series_points は1人1行のまま（取り込みが 2nd>1st>シリーズの優先で絞る）。docs/design/pointrank-multi-tables';

REVOKE ALL ON public.racer_series_points_by_table FROM PUBLIC, anon, authenticated;
ALTER TABLE public.racer_series_points_by_table ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS racer_series_points_by_table_public_read ON public.racer_series_points_by_table;
CREATE POLICY racer_series_points_by_table_public_read ON public.racer_series_points_by_table
  FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT ON public.racer_series_points_by_table TO anon, authenticated;
GRANT SELECT ON public.racer_series_points_by_table TO claude_ro;
GRANT SELECT, INSERT, UPDATE ON public.racer_series_points_by_table TO service_role;
