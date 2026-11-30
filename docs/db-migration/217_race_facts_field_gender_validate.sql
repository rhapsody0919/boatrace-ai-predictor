-- 217: 215 で NOT VALID で足した race_facts の CHECK 3本を検証する（データの欠け J1b の M2。docs/design/data-gaps/db-draft.md §1）
--
-- 背景: 215 は CHECK を NOT VALID で足した（新しく書く行にだけ効く）。ここで既存の行も検証し、3本を検証済みにする。
--   215 と同じトランザクションにしないのは、ADD CONSTRAINT の ACCESS EXCLUSIVE の錠を持ったまま全行を読むのを避けるため。
--   VALIDATE は SHARE UPDATE EXCLUSIVE で、読みも書きも止めない。オーナー決定（2026-11-30、窓口の会話「J の DB の変更は『承認』」）。
--
-- 適用前の確認（読み取り。2026-11-30 17:25 JST に窓口が流した: 215 の後、3本とも convalidated=false、field_gender の列あり。
--   語彙の外は 14:40 JST の時点で0行）:
--   SELECT conname, convalidated FROM pg_constraint WHERE conrelid = 'public.race_facts'::regclass
--     AND conname IN ('race_facts_field_gender_check', 'race_facts_wind_sector_check', 'race_facts_tide_phase_check');
--   -> 3行で、全部 false
--   SELECT wind_sector, count(*) FROM public.race_facts GROUP BY 1;  -> 5区分と NULL だけ
--   SELECT tide_phase, count(*) FROM public.race_facts GROUP BY 1;   -> NULL だけ
--
-- 適用後の確認（読み取りのみ）: 上の pg_constraint の SELECT -> 3行とも true
--
-- 215 を流し直すと 3本は未検証（false）に戻るので、そのときはこの 217 も流し直す。
-- 戻し: 要らない（検証済みの印を外す文は無い。外したいなら 215 の戻しで CHECK ごと消す）

SET LOCAL lock_timeout = '10s';

ALTER TABLE public.race_facts VALIDATE CONSTRAINT race_facts_field_gender_check;
ALTER TABLE public.race_facts VALIDATE CONSTRAINT race_facts_wind_sector_check;
ALTER TABLE public.race_facts VALIDATE CONSTRAINT race_facts_tide_phase_check;
