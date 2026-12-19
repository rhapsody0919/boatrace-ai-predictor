-- 242: /ai-prediction の「当たった割合」の材料を日ごとの件数で持つ、outer_alert_daily の列 picks（jsonb）
-- 経緯: AGENTS.md の安全の3「作り手はマイグレーションを作らない」の例外。オーナーが 2026-12-19 に窓口の会話で直接「入れて良い」と答え、窓口が作った。
--   列の中身（当たった割合の表）はオーナー承認 2026-12-18。書き手（scripts/daily/generate-rookie-daily.js・scripts/maintenance/backfill-outer-alert-picks.js）は #5155 で master にあり、列が無い DB では picks を外して書く。
-- 設計: docs/design/ai-prediction-page/db-draft.md（system-architect 2026-12-18、案Z＝新しい列）。形は src/pure/aiTabPicks.js。
-- 変更: 列1つ（NULL 可・既定なし。表は書き換わらない）を足すだけ。既存の列・ポリシー・GRANT は変えない。冪等（IF NOT EXISTS）。
--   anon は表ごとの SELECT を持つので新しい列も読める（画面が読む）。article_ro（241）は列を絞った GRANT なので picks は読めない（足すなら別に GRANT）。
-- 当てる時: 朝のジョブの窓（JST 07:00〜08:30）を避ける。
-- 確かめ（claude_ro）: 前 SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='outer_alert_daily' AND column_name='picks'; → 0、後 → 1
-- 後: node scripts/maintenance/backfill-outer-alert-picks.js の dry-run → --apply（オーナー。07:00〜08:30 を避ける）。
--   事後に範囲の picks が NULL の行0・各日の n ≤ その日の予想の行数・もう一度 dry-run して書く行0。
-- 戻し: 画面の読み手の revert が本番に出たのを確かめてから。ALTER TABLE public.outer_alert_daily DROP COLUMN IF EXISTS picks;

BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.outer_alert_daily ADD COLUMN IF NOT EXISTS picks jsonb;

COMMENT ON COLUMN public.outer_alert_daily.picks IS
  'AI予想タブの朝の見込みの当たりの日ごとの件数（/ai-prediction の当たった割合）。形は src/pure/aiTabPicks.js（v・n・fav・b1・exacta_rank・trifecta_rank・fixed・mv・bins）。NULL＝まだ数えていない日。朝の見込みだけで数える';

COMMIT;
