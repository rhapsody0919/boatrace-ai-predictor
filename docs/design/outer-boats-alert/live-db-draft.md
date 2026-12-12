# 未審査の案。適用の根拠にしない

展示の後に締切前の予想を出し直す表 `outer_alert_live` と、朝の特徴量の列の案（[ADR-0117](../../adr/0117-outer-alert-live-update.md)）。マイグレーションは作り手が作らない（AGENTS.md の安全の3）。人がマイグレーションの PR にし、番号は PR を作るときに origin/master の最大＋1。型・権限・ポリシーは `docs/db-migration/230_outer_alert_tables_and_rpc.sql` に合わせた（076 の後は GRANT しないと anon が読めない）。
審査: system-architect 2026-12-12 は設計（ADR-0117 の元）まで。この SQL は未審査。

## SQL の案

```sql
SET LOCAL lock_timeout = '10s';

-- 朝の特徴量の行列（predict.py が X を出し、朝の行と同時に書く。07:40 と 08:10 のうち先に書いた回の行と必ず対）
ALTER TABLE public.outer_alert_predictions
  ADD COLUMN IF NOT EXISTS x_morning jsonb;  -- NULL 可。{"cols":["boat","cls",…],"rows":[[…6艇分…]]} 欠けは null。既存の行は NULL のまま（その日のレースは live を作らない）

CREATE TABLE IF NOT EXISTS public.outer_alert_live (
  race_id             text        PRIMARY KEY,
  race_date           date        NOT NULL,
  racer_ids           integer[]   NOT NULL,  -- 計算に使った今の出走表。朝の行の racer_ids と同じときだけ書く
  p_win               real[]      NOT NULL,  -- 朝の outer_alert_predictions と同じ形・同じ意味（6艇）
  p_top2              real[]      NOT NULL,
  p_top3              real[]      NOT NULL,
  p_trifecta          real[]      NOT NULL,  -- 120組、[w,j,k] の辞書順、和は1
  cond_top            jsonb,                 -- 朝と同じ形（新人を除く1着の上位3艇と、条件つきの2着・3着の上位2艇）
  wx_src              text        NOT NULL CHECK (wx_src IN ('prev_result', 'beforeinfo_prev', 'missing')),  -- ADR-0117 の気象の取り方
  wx                  jsonb,                 -- 使った R−1 の気象 {"ws":…,"wh":…,"wsec":…}。missing なら NULL。毎日の照合（翌日の race_facts の R−1 との一致）の元
  morning_model_version text      NOT NULL,  -- 朝の行の model_version
  live_model_version  text        NOT NULL,  -- Storage の木の版（manifest）
  computed_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (left(race_id, 10) = to_char(race_date, 'YYYY-MM-DD')),
  CHECK (cond_top IS NULL OR (jsonb_typeof(cond_top) = 'array' AND jsonb_array_length(cond_top) BETWEEN 1 AND 3)),
  CHECK ((wx_src = 'missing') = (wx IS NULL)),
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
DROP POLICY IF EXISTS outer_alert_live_read ON public.outer_alert_live;
CREATE POLICY outer_alert_live_read ON public.outer_alert_live FOR SELECT TO anon, authenticated USING (true);
-- GRANT・REVOKE は1文に1表（verify-migration-rls は ON の直後の表しか見ない）
REVOKE ALL ON public.outer_alert_live FROM anon, authenticated;
GRANT SELECT ON public.outer_alert_live TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.outer_alert_live TO service_role;
```

## 読み手と書き手

- 書き手: 専用 Cron の JS（service_role）だけ。`ON CONFLICT (race_id) DO NOTHING`。朝の `x_morning` は朝のジョブ（predict.py の出力を `generate-outer-alert.js` が、列があるときだけ書く。列が無い間も朝は動く）
- 読み手: 画面は anon の SELECT（230 の `outer_alert_predictions` と同じ。値は朝の予想と同じ公開の確率）。前向きの判定の後まで読まない。`x_morning` は特徴量なので、画面の select は列を名指しし `x_morning` を読まない
- 先に列を足すので、出ている版のコード（`x_morning` を知らない）と両立する

## 試験の案（PGlite。本番には接続しない）

`scripts/maintenance/verify-outer-alert-migration.js` と同じ型で、新しいファイルに置く（既存の verify の期待値は変えない）。

- NOSUPERUSER の役で2回当てて落ちない（冪等）。`inspectMigration`（`scripts/lib/dbApplySql.js`）で拒否が無い
- CHECK: 配列の長さ・次元・p_trifecta の120要素・要素の NULL と範囲の外・知らない `wx_src`・`wx_src='missing'` で wx があるとき・`wx_src` が missing でなく wx が NULL のとき・cond_top の件数・race_id と日付の不一致
- 権限: anon・authenticated は SELECT でき INSERT できない。service_role は INSERT でき、同じ race_id の2回目は ON CONFLICT DO NOTHING で最初の値が残る
- 既存の行（`x_morning` が NULL）が `ADD COLUMN` の後も読め、列を足しても `outer_alert_predictions` の CHECK・ポリシーが変わらない

## 適用と戻し

- 適用: マイグレーションの PR（人）→ オーナーの db-apply。適用前に `SELECT to_regclass('public.outer_alert_live')` が NULL、`information_schema.columns` に `x_morning` が無いことを読み取りで確かめる（claude_ro。表が既にあれば `IF NOT EXISTS` は黙って何もしないので、あれば中身と制約を見比べる）
- 事後の確認を1文で。期待は `t,t,t,f,t`:

```sql
SELECT concat_ws(',', c.relrowsecurity, has_table_privilege('anon', c.oid, 'select'), has_table_privilege('service_role', c.oid, 'insert'),
  has_table_privilege('anon', c.oid, 'insert'),
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'outer_alert_predictions' AND column_name = 'x_morning'))
FROM pg_class c WHERE c.oid = 'public.outer_alert_live'::regclass;
```

- 適用の後: `scrape_job_state` の行（job=outer_alert_live、shadow）を人が入れ、live への切り替えもオーナー
- 戻し（書き手の Cron を止めてから。画面が読む前）: `BEGIN; SET LOCAL lock_timeout = '10s'; DROP TABLE IF EXISTS public.outer_alert_live; ALTER TABLE public.outer_alert_predictions DROP COLUMN IF EXISTS x_morning; COMMIT;`
- 戻し（前向きの判定の材料に使った後）: 表は消さない。締切の前に固定した値は作り直せないので、消すなら先に CSV に書き出す
