-- 215: race_facts に男女の区分 field_gender を足し、語彙の CHECK を3本 NOT VALID で足す（データの欠け J1b の M1。docs/design/data-gaps/db-draft.md §1）
--
-- 背景: 女子戦を6艇の選手の性別（racer_sex、214）から決める。書き手（RACE_FACTS_RULE_VERSION 4）は、この適用を確かめた後の別の PR。
--   設計の審査: system-architect（2026-11-30、P0 なし、指摘は db-draft に反映）。オーナー決定（2026-11-30、取りまとめの会話「推奨通り進めたい」）。
--
-- 変更: 列を1つ足す（NULL を許し、既定値なし＝表を書き換えない）。名前つきの CHECK を3本、NOT VALID で足す（既存の行を読まない。
--   新しく書く行にだけ効く）。検証（VALIDATE）は 216 で別に流す（同じトランザクションで流すと ACCESS EXCLUSIVE の錠を持ったまま全行を読む）。
--   冪等（ADD COLUMN IF NOT EXISTS・DROP CONSTRAINT IF EXISTS）。流し直すと CHECK は未検証に戻るので、そのときは 216 も流し直す。
--   古い版のコードは field_gender を書かないので影響を受けない。get_racer_runs は to_jsonb(f) で列を全部返す。
--
-- 当てる時: kb の CLI が止まっている間で、race_facts_main の起動（30分ごと）の合間。ADD CONSTRAINT を含むので db-apply は heavy。
--
-- 適用前の確認（読み取り。2026-11-30 14:40 JST に窓口が流した: wind_sector は tail_strong・tail・calm_cross・head・head_strong・NULL だけ、tide_phase は NULL だけ）:
--   SELECT wind_sector, count(*) FROM public.race_facts GROUP BY 1;
--   SELECT tide_phase, count(*) FROM public.race_facts GROUP BY 1;
--
-- 適用後の確認（読み取りのみ）:
--   SELECT conname, convalidated FROM pg_constraint WHERE conrelid = 'public.race_facts'::regclass
--     AND conname IN ('race_facts_field_gender_check', 'race_facts_wind_sector_check', 'race_facts_tide_phase_check');
--   -> 3行で、全部 false
--   SELECT attname FROM pg_attribute WHERE attrelid = 'public.race_facts'::regclass AND attname = 'field_gender' AND NOT attisdropped;
--   -> 1行
--
-- 戻し（書き手を先に戻してから）:
--   BEGIN; SET LOCAL lock_timeout = '10s';
--   ALTER TABLE public.race_facts DROP CONSTRAINT IF EXISTS race_facts_field_gender_check;
--   ALTER TABLE public.race_facts DROP CONSTRAINT IF EXISTS race_facts_wind_sector_check;
--   ALTER TABLE public.race_facts DROP CONSTRAINT IF EXISTS race_facts_tide_phase_check;
--   ALTER TABLE public.race_facts DROP COLUMN IF EXISTS field_gender; COMMIT;

SET LOCAL lock_timeout = '10s';

ALTER TABLE public.race_facts ADD COLUMN IF NOT EXISTS field_gender text;

ALTER TABLE public.race_facts DROP CONSTRAINT IF EXISTS race_facts_field_gender_check;
ALTER TABLE public.race_facts ADD CONSTRAINT race_facts_field_gender_check
  CHECK (field_gender IS NULL OR field_gender IN ('female', 'male', 'mixed')) NOT VALID;

ALTER TABLE public.race_facts DROP CONSTRAINT IF EXISTS race_facts_wind_sector_check;
ALTER TABLE public.race_facts ADD CONSTRAINT race_facts_wind_sector_check
  CHECK (wind_sector IS NULL OR wind_sector IN ('tail_strong', 'tail', 'calm_cross', 'head', 'head_strong')) NOT VALID;

ALTER TABLE public.race_facts DROP CONSTRAINT IF EXISTS race_facts_tide_phase_check;
ALTER TABLE public.race_facts ADD CONSTRAINT race_facts_tide_phase_check
  CHECK (tide_phase IS NULL OR tide_phase IN ('rising', 'falling', 'high', 'low', 'none')) NOT VALID;

COMMENT ON COLUMN public.race_facts.field_gender IS
  '出走した艇（欠場を除く）の選手の性別（racer_sex.sex）から書き手が決める区分。全員女子=female・全員男子=male・混ざる=mixed、1艇でも性別が分からなければ NULL（docs/design/data-gaps）';
