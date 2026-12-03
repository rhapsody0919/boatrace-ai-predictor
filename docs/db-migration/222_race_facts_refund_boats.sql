-- 222: race_facts に返還艇の枠番 refund_boats を足す（レーン F、前集計の書き手の読みを facts に替えるため。docs/design/race-facts-refund-boats/db-draft.md の M1）
--
-- 背景: outcome_distribution・nige_outcome_distribution・venue_grade_boat_stats の3族は、着の位置にいる返還艇を飛ばす（BOA-579）。
--   race_facts にこの列が無いと、値を変えずに facts へ替えられない。書き手（RACE_FACTS_RULE_VERSION 5）は、この適用を確かめた後の別の PR。
--   設計の審査: system-architect（2026-12-03「直して進める」、指摘は db-draft に反映、#4135）。オーナー決定（2026-12-03、窓口の会話「進める」）。窓口が SQL を写した。
--
-- 変更: 列を1つ足す（NULL を許し、既定値なし＝表を書き換えない、カタログだけの変更）。冪等（ADD COLUMN IF NOT EXISTS）。
--   古い版のコードは refund_boats を書かないので影響を受けない。get_racer_runs は to_jsonb(f) で列を全部返す。
--
-- 当てる時: kb の CLI が止まっている間で、race_facts_main の起動（30分ごと）の合間（215 と同じ）。
-- 確かめ: scripts/maintenance/verify-race-facts-refund-boats-migration.js（212・213・215・217 の後に流して2回で落ちない・型・db-apply の検査）
-- 適用後の確かめ: db-draft.md「埋め戻し」の型の SELECT（期待 smallint[]・false）
-- 戻し: 書き手の PR を戻し、本番のデプロイの sha が revert を含むのを確かめてから
--   BEGIN; SET LOCAL lock_timeout = '10s'; ALTER TABLE public.race_facts DROP COLUMN IF EXISTS refund_boats; COMMIT;

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.race_facts ADD COLUMN IF NOT EXISTS refund_boats smallint[];
COMMENT ON COLUMN public.race_facts.refund_boats IS
  '返還艇の枠番（昇順、返還なしは空配列、NULL は未判定または kb）。本体は race_results.refund_boats の写し（078）';

COMMIT;
