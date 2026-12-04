-- 224: 気象庁の潮位表（推算）の1地点1日1行の表 tide_station_daily を足す（データの欠け J2、docs/design/data-gaps/db-draft.md §2 M3）
--
-- 背景: 潮位は boatrace.jp・K/B・DB のどこにも無い。オーナー決定（2026-12-04）で、干満のある全ての会場について
--   気象庁の推算の潮位表を取り込む。原文「潮位は気にしているファンもいると思うので、全てのデータを用意した方が良いと思った」。
--   検証（#4241・#4242）で効き目が確かめられたのは江戸川のまくりだけ。画面は事実の値（締切の時刻の潮位・上げ下げ・
--   満潮と干潮の時刻）だけを出し、効き目の判定は出さない。設計の審査: system-architect（2026-12-04、P0・P1 なし）。
--
-- 変更: 表を1つ足すだけ（CREATE TABLE IF NOT EXISTS・RLS・ポリシー・REVOKE・GRANT・COMMENT）。既存の表・関数は変えない。冪等。
--   読み手・書き手はまだ無い。古い版のコードは影響を受けない。
--   anon・authenticated は SELECT だけ（出走表・直前情報が直に読む。公開の推算の加工値で、ほかの情報を含まない）。
--   書き手は service_role。facts_coverage（212）と同じ書き方。backfill_progress（212）は source に CHECK が無いので変えない。
--
-- 適用前の確認（読み取り。claude_ro）:
--   SELECT to_regclass('public.tide_station_daily');
--   -> NULL（表が既にあれば CREATE TABLE IF NOT EXISTS は黙って何もしないので、当てずに中身と制約を見比べる）
--   締切の最大は 22:54（2026-12-04 の読み取り、race_facts.deadline_time。23時台は0件）。読み手は d と d+1 の2行を取る設計のまま
--
-- 適用後の確認（読み取りのみ）:
--   SELECT contype, count(*) FROM pg_constraint WHERE conrelid = 'public.tide_station_daily'::regclass GROUP BY 1 ORDER BY 1;
--   -> c 5（station_code・hourly_cm・source・数の一致・4回まで）、p 1
--   SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tide_station_daily'::regclass;
--   -> true
--   SELECT has_table_privilege('anon', 'public.tide_station_daily', 'select'), has_table_privilege('anon', 'public.tide_station_daily', 'insert'),
--          has_table_privilege('service_role', 'public.tide_station_daily', 'insert'), has_table_privilege('claude_ro', 'public.tide_station_daily', 'select');
--   -> true, false, true, true
--   SELECT policyname FROM pg_policies WHERE tablename = 'tide_station_daily';
--   -> tide_station_daily_read の1行
--   行を入れた後に、anon のキーの REST（/rest/v1/tide_station_daily?select=tide_date&limit=1）で1行返ること
--     （has_table_privilege は GRANT しか見ず、claude_ro は BYPASSRLS なので、ポリシーの効きはこれで見る）
--
-- 適用の後: 書き手の PR（Cron tide_table は今年と翌年だけ。2019〜前年は scripts/maintenance の CLI をオーナーが --apply）。
--
-- 戻し（書き手と Cron を先に止めた後）:
--   BEGIN; SET LOCAL lock_timeout = '10s'; DROP TABLE IF EXISTS public.tide_station_daily; COMMIT;
--   （取り直しは気象庁の約99ファイル）
--
-- 検証: scripts/maintenance の verify-tide-station-daily-migration.js（PGlite、本番には接続しない）

SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.tide_station_daily (
  station_code text        NOT NULL CHECK (station_code ~ '^[A-Z0-9]{2}$'),  -- 気象庁の地点記号（例 TK）。会場との対応は src/data の定数
  tide_date    date        NOT NULL,                                        -- JST の日
  hourly_cm    smallint[]  NOT NULL CHECK (array_ndims(hourly_cm) = 1 AND array_lower(hourly_cm, 1) = 1
                                           AND array_length(hourly_cm, 1) = 24 AND array_position(hourly_cm, NULL) IS NULL),
  high_times   time[]      NOT NULL DEFAULT '{}',                           -- 満潮の時刻（時刻順。予測されない回は詰める）
  high_cm      smallint[]  NOT NULL DEFAULT '{}',
  low_times    time[]      NOT NULL DEFAULT '{}',                           -- 干潮の時刻
  low_cm       smallint[]  NOT NULL DEFAULT '{}',
  source       text        NOT NULL CHECK (source IN ('jma_suisan')),
  fetched_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (station_code, tide_date),
  CHECK (cardinality(high_times) = cardinality(high_cm) AND cardinality(low_times) = cardinality(low_cm)),
  CHECK (cardinality(high_times) <= 4 AND cardinality(low_times) <= 4)
);

COMMENT ON TABLE public.tide_station_daily IS
  '気象庁の潮位表（推算・天文潮）の1地点1日1行（docs/design/data-gaps）。hourly_cm は 0〜23時（JST）の毎時の潮位（cm、地点ごとの潮位表基準面。地点の間で比べない）。満潮・干潮は時刻順、予測されない回（9999/999）は詰める。会場と地点の対応は src/data の定数。facts の書き手と、出走表・直前情報の画面（匿名の SELECT）が読む。出典: 気象庁ホームページ';

ALTER TABLE public.tide_station_daily ENABLE ROW LEVEL SECURITY;

-- 画面が読む。公開の推算の加工値で、ほかの情報を含まない。facts_coverage（212）と同じ書き方
DROP POLICY IF EXISTS tide_station_daily_read ON public.tide_station_daily;
CREATE POLICY tide_station_daily_read ON public.tide_station_daily FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.tide_station_daily FROM anon;
REVOKE ALL ON public.tide_station_daily FROM authenticated;
GRANT SELECT ON public.tide_station_daily TO anon;
GRANT SELECT ON public.tide_station_daily TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tide_station_daily TO service_role;
