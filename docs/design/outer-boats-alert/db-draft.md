# 未審査の案。適用の根拠にしない

5号艇・6号艇アラートと新人の一覧の表の案（[plan.md](plan.md) §4）。マイグレーションは作り手が作らない（AGENTS.md の安全の3）。人がマイグレーションの PR にし、番号は PR を作るときに origin/master の最大＋1 にする。

## SQL の案

```sql
SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.outer_alert_predictions (
  race_id        text        NOT NULL,
  boat_number    smallint    NOT NULL CHECK (boat_number BETWEEN 1 AND 6),
  racer_id       integer,
  p_win          real        CHECK (p_win BETWEEN 0 AND 1),
  p_top3         real        CHECK (p_top3 BETWEEN 0 AND 1),
  p_top3_rookie  real        CHECK (p_top3_rookie BETWEEN 0 AND 1),
  is_rookie      boolean     NOT NULL DEFAULT false,
  alert_band     smallint    CHECK (alert_band BETWEEN 0 AND 2),
  model_version  text        NOT NULL,
  generated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (race_id, boat_number),
  CHECK (alert_band IS NULL OR boat_number IN (5, 6)),
  CHECK (is_rookie = (p_top3_rookie IS NOT NULL))
);
-- 今日のアラートと直近30日を読む
CREATE INDEX IF NOT EXISTS outer_alert_predictions_alert_idx
  ON public.outer_alert_predictions (race_id) WHERE alert_band IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.rookie_daily (
  race_date      date        NOT NULL,
  racer_id       integer     NOT NULL,
  debut_date     date        NOT NULL,
  runs_before    integer     NOT NULL,
  monthly_top3   jsonb       NOT NULL,  -- [{"m":"2026-11","n":31,"top3":7}, …]（デビューの月から前月まで＋今月の途中）
  race_ids       text[]      NOT NULL,  -- 今日出るレース
  generated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (race_date, racer_id)
);

CREATE TABLE IF NOT EXISTS public.rookie_milestones (
  racer_id          integer     NOT NULL,
  kind              text        NOT NULL CHECK (kind IN ('first_win', 'first_final', 'first_top3')),
  achieved_on       date        NOT NULL,
  race_id           text        NOT NULL,
  days_since_debut  integer     NOT NULL,
  run_no            integer     NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (racer_id, kind)
);
CREATE INDEX IF NOT EXISTS rookie_milestones_achieved_idx ON public.rookie_milestones (achieved_on);

ALTER TABLE public.outer_alert_predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rookie_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rookie_milestones ENABLE ROW LEVEL SECURITY;
CREATE POLICY outer_alert_predictions_read ON public.outer_alert_predictions FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY rookie_daily_read ON public.rookie_daily FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY rookie_milestones_read ON public.rookie_milestones FOR SELECT TO anon, authenticated USING (true);
REVOKE INSERT, UPDATE, DELETE ON public.outer_alert_predictions, public.rookie_daily, public.rookie_milestones FROM anon, authenticated;
```

- race_id に races への外部キーは付けない。今の予想の表（watson_predictions 等）に合わせる。付けるかどうかは審査で決める
- 行の数: outer_alert_predictions は1日約900行、年に約33万行。rookie_daily は1日約30行。rookie_milestones は新人1人に3行まで

## 試験（適用の前、手元の PGlite か SQL Editor の BEGIN … ROLLBACK）

1. 5号艇に alert_band=1 の行が入り、2号艇に alert_band=1 の行は CHECK で落ちる
2. is_rookie=true で p_top3_rookie が NULL の行は落ちる
3. anon で SELECT が通り、INSERT が拒否される
4. 同じ (race_id, boat_number) の upsert が1行のまま

## 適用と戻し

- 適用: マイグレーションの PR（人）→ オーナーの db-apply → 事後の確認（3表の relrowsecurity が true、anon の SELECT が true・INSERT が false）
- 戻し: 読むのは新しい画面とジョブだけなので、先に画面のフラグを外し、ジョブを止めてから消す
  `BEGIN; SET LOCAL lock_timeout = '10s'; DROP TABLE IF EXISTS public.rookie_milestones; DROP TABLE IF EXISTS public.rookie_daily; DROP TABLE IF EXISTS public.outer_alert_predictions; COMMIT;`
