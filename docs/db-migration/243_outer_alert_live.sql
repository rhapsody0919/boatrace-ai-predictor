-- 243: AI予想の締切前の出し直し（ADR-0117 c'）の、朝の特徴量の列 outer_alert_predictions.x_morning と表 outer_alert_live
-- 経緯: AGENTS.md の安全の3「作り手はマイグレーションを作らない」の例外。オーナーが 2026-12-20 に窓口の会話で直接「マイグレーションを、窓口が作ってよい」と答え、窓口が作った。ADR-0117 は同日に採用（#5239）。
-- 設計: docs/design/outer-boats-alert/live-db-draft.md（SQL は案のまま）。権限の型は 231（anon・authenticated に何も開けず service_role だけ）。
-- 変更: 既存の表に NULL 可の列を1つ足し（既存の行は NULL のまま、書き換えない）、新しい表を1つ作るだけ。既存の列・CHECK・ポリシー・GRANT は変えない。冪等（IF NOT EXISTS）。
--   書き手: x_morning は scripts/daily/generate-outer-alert.js（列があるときだけ書く、#4778）。outer_alert_live は専用 Cron（未マージ。mode=live の行を人が入れるまで書かない）。画面はどちらも読まない。
--   x_morning は 230 の表単位の GRANT SELECT とポリシーに乗るので anon も REST から読める（承知の上。live-db-draft.md）。outer_alert_live は anon・authenticated に開けない。
-- 当てる時: 朝のジョブの窓（JST 07:00〜08:30）を避ける。
-- 確かめ（claude_ro）: 前 SELECT to_regclass('public.outer_alert_live') → NULL、
--   SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='outer_alert_predictions' AND column_name='x_morning'; → 0
--   後 → 下の1文が t,f,t,f,t,17（CHECK 16＋主キー1。NOT NULL は版で数え方が違うので contype で絞る。RLS・anon の SELECT・service_role の INSERT・authenticated の SELECT・x_morning の有無・制約の数）
--   SELECT concat_ws(',', c.relrowsecurity, has_table_privilege('anon', c.oid, 'select'), has_table_privilege('service_role', c.oid, 'insert'), has_table_privilege('authenticated', c.oid, 'select'), EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='outer_alert_predictions' AND column_name='x_morning'), (SELECT count(*) FROM pg_constraint WHERE conrelid = c.oid AND contype IN ('c','p'))) FROM pg_class c WHERE c.oid = 'public.outer_alert_live'::regclass;
-- 戻し（順番を守る）: (1) x_morning の書き手を止める PR (2) 専用 Cron を止める (3) BEGIN; SET LOCAL lock_timeout = '10s'; DROP TABLE IF EXISTS public.outer_alert_live; ALTER TABLE public.outer_alert_predictions DROP COLUMN IF EXISTS x_morning; COMMIT;
--   前向きの判定の材料に使った後は表も列 x_morning も消さない（作り直せない。消すなら先に両方を CSV に書き出す）
--   戻しの後の確かめ: SELECT to_regclass('public.outer_alert_live') → NULL、上の information_schema の1文 → 0

SET LOCAL lock_timeout = '10s';

-- 朝の特徴量の行列（predict.py が X を出し、朝の行と同時に書く。07:40 と 08:10 のうち先に書いた回の行と必ず対）
ALTER TABLE public.outer_alert_predictions
  ADD COLUMN IF NOT EXISTS x_morning jsonb;  -- NULL 可。{"cols":["boat","cls",…],"rows":[[…],…6行]} 欠けは null。既存の行は NULL のまま（その日のレースは live を作らない）

CREATE TABLE IF NOT EXISTS public.outer_alert_live (
  race_id             text        PRIMARY KEY CHECK (race_id ~ '^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}$'),  -- 形は 231 と同じ。末尾2桁がレース番号
  race_date           date        NOT NULL,
  racer_ids           integer[]   NOT NULL,  -- 計算に使った今の出走表。朝の行の racer_ids と同じときだけ書く
  p_win               real[]      NOT NULL,  -- 朝の outer_alert_predictions と同じ形・同じ意味（6艇）
  p_top2              real[]      NOT NULL,
  p_top3              real[]      NOT NULL,
  p_trifecta          real[]      NOT NULL,  -- 120組、[w,j,k] の辞書順、和は1
  cond_top            jsonb,                 -- 朝と同じ形（新人を除く1着の上位3艇と、条件つきの2着・3着の上位2艇）
  x_late              jsonb       NOT NULL,  -- 展示後の入力 {"cols":["ex","ex_rank","ex_minus_min","ex_minus_mean","ex_minus_b1","ws_cp","wh_cp","wsec_cp"],"rows":[6艇分]}。欠けは null。wsec_cp は数 0〜4（calm_cross=0, tail=1, tail_strong=2, head=3, head_strong=4）。毎日の照合（翌日の race_facts の R−1 との一致）の元
  wx_src              text        NOT NULL CHECK (wx_src IN ('prev_result', 'beforeinfo_prev', 'missing')),  -- ADR-0117 の気象の取り方
  wx_observed_at      timestamptz,           -- 使った R−1 の気象の観測時刻（race_conditions.weather_observed_at）。missing なら NULL
  morning_model_version text      NOT NULL,  -- 朝の行の model_version
  live_model_version  text        NOT NULL,  -- Storage の木の版（manifest）
  computed_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (left(race_id, 10) = to_char(race_date, 'YYYY-MM-DD')),
  CHECK (cond_top IS NULL OR (jsonb_typeof(cond_top) = 'array' AND jsonb_array_length(cond_top) BETWEEN 1 AND 3)),
  CHECK ((wx_src = 'missing') = (wx_observed_at IS NULL)),
  CHECK (right(race_id, 2) <> '01' OR wx_src = 'missing'),  -- 1R は R−1 が無いので常に欠け
  CHECK (jsonb_typeof(x_late -> 'rows') = 'array' AND jsonb_array_length(x_late -> 'rows') = 6),
  CHECK (array_ndims(racer_ids) = 1 AND array_lower(racer_ids, 1) = 1 AND cardinality(racer_ids) = 6),
  CHECK (array_ndims(p_win) = 1 AND array_lower(p_win, 1) = 1 AND cardinality(p_win) = 6),
  CHECK (array_ndims(p_top2) = 1 AND array_lower(p_top2, 1) = 1 AND cardinality(p_top2) = 6),
  CHECK (array_ndims(p_top3) = 1 AND array_lower(p_top3, 1) = 1 AND cardinality(p_top3) = 6),
  CHECK (array_ndims(p_trifecta) = 1 AND array_lower(p_trifecta, 1) = 1 AND cardinality(p_trifecta) = 120),
  CHECK (array_position(p_win, NULL) IS NULL AND 0 <= ALL(p_win) AND 1 >= ALL(p_win)),
  CHECK (array_position(p_top2, NULL) IS NULL AND 0 <= ALL(p_top2) AND 1 >= ALL(p_top2)),
  CHECK (array_position(p_top3, NULL) IS NULL AND 0 <= ALL(p_top3) AND 1 >= ALL(p_top3)),
  CHECK (array_position(p_trifecta, NULL) IS NULL AND 0 <= ALL(p_trifecta) AND 1 >= ALL(p_trifecta))
);
CREATE INDEX IF NOT EXISTS outer_alert_live_date_idx ON public.outer_alert_live (race_date);

COMMENT ON TABLE public.outer_alert_live IS
  '展示の後・締切の前に1回だけ書く出し直し（ADR-0117）。書き手は専用 Cron の JS。ON CONFLICT DO NOTHING で書いた後は直さない。画面は前向きの判定の後まで読まない。新人の3着内（p_top3_rookie）は持たず、朝の行を使う';

ALTER TABLE public.outer_alert_live ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.outer_alert_live FROM anon;
REVOKE ALL ON public.outer_alert_live FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.outer_alert_live TO service_role;
-- anon・authenticated のポリシーと GRANT は作らない（231 と同じ）。画面を切り替える PR のマイグレーションで足す
