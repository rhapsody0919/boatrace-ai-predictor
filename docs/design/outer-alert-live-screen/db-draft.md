# 未審査の案。適用の根拠にしない

展示の後に計算し直した AI 予想（`outer_alert_live`、[ADR-0117](../../adr/0117-outer-alert-live-update.md)「画面」と追記）を anon が読むための権限の案。
作り手はマイグレーションを作らない（AGENTS.md の安全の3）。人がマイグレーションの PR にし、番号は PR を出す時の origin/master の最大＋1。
表は `243_outer_alert_live.sql` で作成済み（anon・authenticated には何も開けていない）。243 のファイルは直さず、表の注釈はこのマイグレーションの `COMMENT ON TABLE` で替える。

## 当てる条件と時

- オーナーが DB の権限を承認している（画面の形の承認 2026-12-30 は、旗・DB の権限・本番に出すことを含まない）
- 当てた時点で、画面の旗が切れていても REST から読める。承知の上で当てる
- 当てる時は、最終レースの後から朝の生成の前まで
- authenticated には開けない（今の画面は anon だけで読む）

## 当てる前の確かめ

```sql
-- 0,0 の想定（ポリシー0本・anon が読める列0）
SELECT concat_ws(',',
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'outer_alert_live'),
  (SELECT count(*) FROM pg_attribute a WHERE a.attrelid = 'public.outer_alert_live'::regclass AND a.attnum > 0 AND NOT a.attisdropped
     AND has_column_privilege('anon', a.attrelid, a.attnum, 'select'))) AS before;
```

## SQL の案

開けるのは読むことだけで、列は画面の問い合わせ（`src/services/predictionQueries6.js`）が使う10列。`race_date` はその日の一覧の絞り込みに要る。`live_model_version` は、過去の成績をその行の版の物だけ出すために要る（版で引けないと、展示後の予想を改良した後に、前の版の行へ新しい版の成績が付く。system-architect の審査、2027-01-01）。

```sql
SET LOCAL lock_timeout = '10s';

GRANT SELECT (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_trifecta, x_late, wx_src, live_model_version)
  ON public.outer_alert_live TO anon;

DROP POLICY IF EXISTS outer_alert_live_anon_read ON public.outer_alert_live;
CREATE POLICY outer_alert_live_anon_read ON public.outer_alert_live
  FOR SELECT TO anon USING (true);

COMMENT ON TABLE public.outer_alert_live IS
  '展示の後・締切の前に1回だけ書く出し直し（ADR-0117 と 2026-12-30 の追記）。書き手は専用 Cron の JS。ON CONFLICT DO NOTHING で書いた後は直さない。anon は画面が使う10列だけ読む。新人の3着内（p_top3_rookie）は持たず、朝の行を使う';
```

- 開けない列: `cond_top`・`wx_observed_at`・`morning_model_version`・`computed_at`。`select=*` の要求は権限の不足で落ちる
- 行は締切の前にだけ書かれ、後から直さないので、ポリシーで時刻を絞らない
- 画面に出し始める日より前のレースは画面の定数 `OUTER_ALERT_LIVE_FROM` で読まない（DB では絞らない。過去の行も REST からは読める）

## 当てた後の確かめ

```sql
-- 10,f,f,f,f,f,t,1 の想定（anon が読める列・anon の INSERT・UPDATE・DELETE・authenticated の読み・article_ro の読み・service_role の INSERT・ポリシー）
SELECT concat_ws(',',
  (SELECT count(*) FROM pg_attribute a WHERE a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
     AND has_column_privilege('anon', t.oid, a.attnum, 'select')),
  has_any_column_privilege('anon', t.oid, 'insert'),
  has_any_column_privilege('anon', t.oid, 'update'),
  has_table_privilege('anon', t.oid, 'delete'),
  has_any_column_privilege('authenticated', t.oid, 'select'),
  has_any_column_privilege('article_ro', t.oid, 'select'),
  has_table_privilege('service_role', t.oid, 'insert'),
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'outer_alert_live')) AS after
FROM (SELECT 'public.outer_alert_live'::regclass::oid AS oid) t;
```

## 戻し（順番）

急ぐときはポリシーを落とすだけで anon は0行になる。続けて旗を切る PR を出し、最後に権限を外す。

```sql
-- 1. すぐ
DROP POLICY IF EXISTS outer_alert_live_anon_read ON public.outer_alert_live;
-- 2. 旗（OUTER_ALERT_LIVE_PUBLIC）を切る PR を出して本番に出す
-- 3. 最後
REVOKE SELECT (race_id, race_date, racer_ids, p_win, p_top2, p_top3, p_trifecta, x_late, wx_src, live_model_version) ON public.outer_alert_live FROM anon;
```

## 手元の確かめ（2027-01-01、PGlite）

243 の後に「SQL の案」を2回当てた。前の確かめは `0,0`、後の確かめは `10,f,f,f,f,f,t,1`。anon は画面の2つの問い合わせ（1レース・その日の一覧）が通り、`select *`・開けない列・書き込みは権限の不足（42501）。authenticated と article_ro は読めない。戻しは、ポリシーを落とした時点で anon が0行、権限を外した後は 42501。本番の役の構成（Supabase の既定の権限）とは同じではないので、当てた後に上の確かめの1文を本番で回す。
