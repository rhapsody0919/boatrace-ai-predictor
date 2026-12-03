-- 223: race_facts に公式の大会の格 official_grade を足す（レーン F、会場別のグレードの集計で CC・QC を公式どおりに分けるため。docs/design/race-facts-refund-boats/db-draft.md の M1 の後半）
--
-- 背景: races.race_grade は同じ日に2つの大会がある節（レディースチャレンジカップ・クイーンズクライマックス）を1つの格にまとめている。
--   race_facts.race_grade は勝率の点の数え方の格（190 と同じ）なので、公式の大会の格を別の列に持つ。返還艇（222、適用済み）と同じ書き手の版の上げ（RACE_FACTS_RULE_VERSION 5）で埋める。
--   設計の審査: system-architect（2026-12-03「直して進める」、指摘は db-draft に反映、#4168）。オーナー決定（2026-12-03、窓口の会話「数え方を直す」）。窓口が SQL を写した。
--
-- 変更: 列を1つ足す（NULL を許し、既定値なし＝表を書き換えない）と、列の注釈3つ。冪等（ADD COLUMN IF NOT EXISTS）。
--   古い版のコードは official_grade を書かないので影響を受けない。get_racer_runs は to_jsonb(f) で列を全部返す。
--
-- 当てる時: kb の CLI が止まっている間で、race_facts_main の起動（30分ごと）の合間（222 と同じ）。期限: 住之江の QC（12/26〜）の前、12/20 ごろまで。
-- 確かめ: scripts/maintenance/verify-race-facts-official-grade-migration.js（212・213・215・217・222 の後に流して2回で落ちない・型・db-apply の検査）
-- 戻し: 書き手の PR を戻し、本番のデプロイの sha が revert を含むのを確かめてから
--   BEGIN; SET LOCAL lock_timeout = '10s'; ALTER TABLE public.race_facts DROP COLUMN IF EXISTS official_grade; COMMIT;

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.race_facts ADD COLUMN IF NOT EXISTS official_grade text;
COMMENT ON COLUMN public.race_facts.refund_boats IS
  '返還艇の枠番（昇順、返還なしは空配列、NULL は未判定または kb）。本体は race_results.refund_boats の写し（078）';
COMMENT ON COLUMN public.race_facts.official_grade IS
  '公式の大会の格。races.race_grade（kb はその日の格）に、同じ日に2つの大会がある節（QC・CC）の組分けだけを当てた値。勝率の点の補正（バトルトーナメント）は当てない';
COMMENT ON COLUMN public.race_facts.race_grade IS
  '勝率の点の数え方の格（190 と同じ。特別な節の補正（split と whole）→ races → race_series → class_code）。公式の大会の格は official_grade';

COMMIT;
