# 未審査の案。適用の根拠にしない

展示の後に締切前の予想を出し直す表 `outer_alert_live` と、朝の特徴量の列の案（[ADR-0117](../../adr/0117-outer-alert-live-update.md)）。マイグレーションは作り手が作らない（AGENTS.md の安全の3）。人がマイグレーションの PR にし、番号は PR を作るときに origin/master の最大＋1。型は `230_outer_alert_tables_and_rpc.sql`、権限は `231_race_result_weather.sql` に合わせた（anon・authenticated には何も開けず、service_role だけ。前例は 231）。
審査: system-architect 2026-12-12 は設計（ADR-0117 の元）まで。この SQL は未審査。

## SQL の案

```sql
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
```

## 読み手と書き手

- 書き手: 専用 Cron の JS（service_role）だけ。`ON CONFLICT (race_id) DO NOTHING`
- 読み手: このマイグレーションでは service_role だけ。anon の SELECT は、画面を切り替える PR（前向きの判定の後）のマイグレーションで足す
- `x_morning` は既存の `outer_alert_predictions` の anon の SELECT（230 のポリシー）で、そのまま anon も読める。特徴量が公開になる点を承知で足す（朝の予想の入力で、非公開の数字ではない）。画面の select は列を名指しし `x_morning` を読まない
- 先に列を足すので、出ている版のコード（`x_morning` を知らない）と両立する

## 書き手の約束（P1。コードの PR で守る）

- `predict.py` は `json.dump(..., allow_nan=False)` で書き、欠けは null にする（NaN・Infinity は JSON にならず jsonb が落ちる）
- `generate-outer-alert.js` の `toRow` で x_morning の形（6行×cols の長さ、要素は有限の数か null）を確かめる。**x_morning だけが不正なら、その列を null にして理由を数え、朝の行は書く**（朝の予想を落とさない）
- 列があるかの確かめは「列が無い」エラーだけを false にし、ほかのエラーは throw する（前例は `scripts/lib/raceresultBackfill/io.js` 36-42行）。列が無い間は x_morning を付けずに朝の行を書く

## 試験の案（PGlite。本番には接続しない）

`scripts/maintenance/verify-outer-alert-migration.js` と同じ型で、新しいファイルに置く（既存の verify の期待値は変えない）。

- NOSUPERUSER の役で2回当てて落ちない（冪等）。`inspectMigration`（`scripts/lib/dbApplySql.js`）で拒否が無い
- CHECK: 配列の長さ・次元・p_trifecta の120要素・要素の NULL と範囲の外・知らない `wx_src`・`wx_src` と `wx_observed_at` の不整合（どちらの向きも）・1R（`...-01`）で missing でない行・x_late の行数が6でない・cond_top の件数・race_id の形と日付の不一致
- 権限: anon・authenticated は SELECT も INSERT もできない。service_role は INSERT でき、同じ race_id の2回目は ON CONFLICT DO NOTHING で最初の値が残る
- 既存の行（`x_morning` が NULL）が `ADD COLUMN` の後も読め、`outer_alert_predictions` の CHECK・ポリシーが変わらない

## 適用と戻し

- 適用: マイグレーションの PR（人）→ オーナーの db-apply。適用前に `SELECT to_regclass('public.outer_alert_live')` が NULL、`information_schema.columns` に `x_morning` が無いことを読み取りで確かめる（claude_ro。表が既にあれば `IF NOT EXISTS` は黙って何もしないので、あれば中身と制約を見比べる）
- 事後の確認を1文で。期待は `t,f,t,f,t,<制約の数>`（制約の数は PGlite の結果から決めて PR に書く。PK と race_id の形を含む CHECK の総数）:

```sql
SELECT concat_ws(',', c.relrowsecurity, has_table_privilege('anon', c.oid, 'select'), has_table_privilege('service_role', c.oid, 'insert'),
  has_table_privilege('authenticated', c.oid, 'select'),
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'outer_alert_predictions' AND column_name = 'x_morning'),
  (SELECT count(*) FROM pg_constraint WHERE conrelid = c.oid))
FROM pg_class c WHERE c.oid = 'public.outer_alert_live'::regclass;
```

- 適用の後: `scrape_job_state` の行（job=outer_alert_live）を人が入れ、Cron の mode=live で書き始める（オーナー。画面はまだ読まない）。画面の切り替えは判定の後の別の操作
- 戻し（順番を守る）: (1) `generate-outer-alert.js` の x_morning の書き込みを戻す PR を先に出す（列を消す前に書き手を止める）、(2) 専用 Cron を止める、(3) `BEGIN; SET LOCAL lock_timeout = '10s'; DROP TABLE IF EXISTS public.outer_alert_live; ALTER TABLE public.outer_alert_predictions DROP COLUMN IF EXISTS x_morning; COMMIT;`
- 戻し（前向きの判定の材料に使った後）: 表は消さない。締切の前に固定した値は作り直せないので、消すなら先に CSV に書き出す
