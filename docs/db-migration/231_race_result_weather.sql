-- 231: 結果のページの水面気象を1レース1行で持つ表 race_result_weather を足す（データの欠け J3、docs/design/data-gaps/db-draft.md §3 M4）
--
-- 背景: 公式の結果のページ（raceresult）にはレースの時点の水面気象がある。後日に取り直して持つ。
--   race_conditions を上書きすると学習のデータ（race_conditions を読む）に発走の後の値が入るので、別の表に置く。
--   マイグレーションの PR は、オーナーが 2026-12-09 に窓口の会話で直接許可した（AGENTS.md の「作り手はマイグレーションを作らない」の例外）。
--
-- 変更: 表を1つ足すだけ（CREATE TABLE IF NOT EXISTS・RLS・REVOKE・GRANT・COMMENT）。既存の表・関数は変えない。冪等。
--   anon・authenticated には何も開けない（読み手は facts の書き手＝service_role だけ。ポリシーは作らない）。
--   書き手（scripts/lib/raceresultBackfill）は表が無い間は何も書かずに待つ。古い版のコードは影響を受けない。
--
-- 適用前の確認（読み取り。claude_ro）:
--   SELECT to_regclass('public.race_result_weather');
--   -> NULL（表が既にあれば CREATE TABLE IF NOT EXISTS は黙って何もしないので、当てずに中身と制約を見比べる）
--
-- 適用後の確認（読み取りのみ）:
--   SELECT contype, count(*) FROM pg_constraint WHERE conrelid = 'public.race_result_weather'::regclass GROUP BY 1 ORDER BY 1;
--   -> c 3（race_id の形・race_id と race_date の一致・気象が全部 NULL でない）、p 1
--   SELECT relrowsecurity FROM pg_class WHERE oid = 'public.race_result_weather'::regclass;
--   -> true
--   SELECT has_table_privilege('anon', 'public.race_result_weather', 'select'), has_table_privilege('service_role', 'public.race_result_weather', 'insert');
--   -> false, true
--
-- 適用の後: 書き手の Cron・mode を live にする（オーナー）。
--
-- 戻し（書き手を先に止めて facts を作り直した後）:
--   BEGIN; SET LOCAL lock_timeout = '10s'; DROP TABLE IF EXISTS public.race_result_weather; COMMIT;

SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.race_result_weather (
  race_id           text        PRIMARY KEY CHECK (race_id ~ '^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}$'),
  race_date         date        NOT NULL,
  weather           text,
  wind_direction    text,
  wind_speed        numeric(4,1),
  wave_height       smallint,
  temperature       numeric(4,1),
  water_temperature numeric(4,1),
  fetched_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (left(race_id, 10) = to_char(race_date, 'YYYY-MM-DD')),
  CHECK (num_nonnulls(weather, wind_direction, wind_speed, wave_height, temperature, water_temperature) > 0)
);

COMMENT ON TABLE public.race_result_weather IS
  '公式の結果のページの水面気象（レースの時点の値）を後日に取り直した1レース1行（docs/design/data-gaps §3.4）。race_conditions（学習のデータが読む）とは別。facts の書き手が condition_source=race_result の出所として読む。wind_direction は画面の矢印の番号の名（race_conditions と同じ）';

ALTER TABLE public.race_result_weather ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.race_result_weather FROM anon;
REVOKE ALL ON public.race_result_weather FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.race_result_weather TO service_role;
