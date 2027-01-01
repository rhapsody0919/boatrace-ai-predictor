# 未審査の案。適用の根拠にしない

2027-01-01 追記: マイグレーション 246 として審査のうえ本番に適用した。正は `docs/db-migration/246_racer_popularity_record.sql` と、書き手は `scripts/lib/racerPopularityRecordJob.js`。

「人気と実際の勝ち数」の DB の案。設計は同じ場所の `design.md`。マイグレーションは作り手が作らない（AGENTS.md 安全の3）。

## SQL（適用した 246 の本文。db-apply が1つのトランザクションで流す）

```sql
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '60s';

-- 選手×日の数。結果の出た日だけを足すので、レースの日より前の行を足せば、後の結果が混ざらない
CREATE TABLE IF NOT EXISTS public.racer_popularity_daily (
  racer_id  integer      NOT NULL,
  race_date date         NOT NULL,
  runs      smallint     NOT NULL CHECK (runs >= 0),   -- 数え直しで走が無くなった行は 0 で上書きする（削除しない）
  wins      smallint     NOT NULL CHECK (wins >= 0 AND wins <= runs),
  top3      smallint     NOT NULL CHECK (top3 >= wins AND top3 <= runs),
  win_exp   numeric(7,4) NOT NULL CHECK (win_exp >= 0),
  top3_exp  numeric(7,4) NOT NULL CHECK (top3_exp >= 0),
  PRIMARY KEY (racer_id, race_date) INCLUDE (runs, wins, top3, win_exp, top3_exp)
);
CREATE INDEX IF NOT EXISTS racer_popularity_daily_date ON public.racer_popularity_daily (race_date);

-- 数え終えた日。画面の期間の表示はこの表から出す（数え終えていない期間を名乗らない）
CREATE TABLE IF NOT EXISTS public.racer_popularity_days (
  race_date    date        PRIMARY KEY,
  races        smallint    NOT NULL CHECK (races >= 0),  -- 数えたレース。開催の無い日・全中止の日は 0
  excluded     jsonb       NOT NULL,                     -- 数えなかったレースの数を理由ごとに
  rule_version smallint    NOT NULL,
  computed_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.racer_popularity_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.racer_popularity_days  ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS racer_popularity_daily_read ON public.racer_popularity_daily;
CREATE POLICY racer_popularity_daily_read ON public.racer_popularity_daily FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS racer_popularity_days_read ON public.racer_popularity_days;
CREATE POLICY racer_popularity_days_read ON public.racer_popularity_days FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.racer_popularity_daily FROM anon, authenticated;
REVOKE ALL ON public.racer_popularity_days FROM anon, authenticated;
GRANT SELECT ON public.racer_popularity_daily TO anon, authenticated;
GRANT SELECT ON public.racer_popularity_days TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.racer_popularity_daily TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.racer_popularity_days TO service_role;

-- p_before の前日まで（直近 p_days 日、上限365）を選手ごとに足す。選手は渡した全員（重複と NULL を除いて上限12）を返し、走が無ければ runs = 0。
-- 数え終えた日が無い・窓の中の数え終えた日に抜けがあるときは、period_start・period_end は NULL
CREATE OR REPLACE FUNCTION public.get_racer_popularity_record(p_racer_ids integer[], p_before date, p_days integer DEFAULT 365)
RETURNS TABLE (racer_id integer, runs integer, wins integer, win_exp numeric, top3 integer, top3_exp numeric,
               period_start date, period_end date)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp
AS $$
  WITH cov AS (
    SELECT CASE WHEN count(*) = max(d.race_date) - min(d.race_date) + 1 THEN min(d.race_date) END AS s,
           CASE WHEN count(*) = max(d.race_date) - min(d.race_date) + 1 THEN max(d.race_date) END AS e
      FROM racer_popularity_days d
     WHERE d.race_date < p_before AND d.race_date >= p_before - LEAST(GREATEST(COALESCE(p_days, 365), 1), 365)
  )
  SELECT i.id, COALESCE(sum(t.runs), 0)::int, COALESCE(sum(t.wins), 0)::int, COALESCE(sum(t.win_exp), 0),
         COALESCE(sum(t.top3), 0)::int, COALESCE(sum(t.top3_exp), 0), cov.s, cov.e
    FROM (SELECT DISTINCT u.id FROM unnest(p_racer_ids) AS u(id) WHERE u.id IS NOT NULL ORDER BY u.id LIMIT 12) AS i
    CROSS JOIN cov
    LEFT JOIN racer_popularity_daily t ON t.racer_id = i.id AND t.race_date BETWEEN cov.s AND cov.e
   GROUP BY i.id, cov.s, cov.e
$$;
REVOKE ALL ON FUNCTION public.get_racer_popularity_record(integer[], date, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_racer_popularity_record(integer[], date, integer) TO anon, authenticated, service_role;
```

## 権限
- 2表は、先に匿名の全権限を外してから SELECT だけを付ける（`racer_st_ranking` 235 と同じ）。値は画面に出す物。書くのは service_role だけ
- RPC は SECURITY INVOKER。匿名が呼んでも読める範囲は表の SELECT と同じ。選手は重複と NULL を除いて12まで、日数は1〜365に切る（NULL は365）
- db-apply の区分: `$$` の本体（関数）を含むので `classifyStatement` は heavy（適用の前に文ごとの判定を確かめる）

## 書き手（JS、専用の Cron。DB の後の PR。mode が off なら何もしない）
- 数える日: 「初日〜昨日で、行が無いか rule_version が今と違う日」を古い順に最大14日 ＋ 「既に数えた日のうち直近7日」。追いつくまで直近7日を先に書かない。初日は `2026-09-29` と今日−365日の遅い方
- 1日ごとに `race_odds_final`・`race_results`・`race_entries`・`race_start_timings` を、4つとも `fetchAll`（range の輪・主キーの並び順つき。`slitCourseDailyJob.js` の `readDayRuns` と同じ形）で読む。`race_entries` は1日で最大1296行
- 返還・欠場は `race_results.refund_boats`。非完走の艇は `race_start_timings.finish_mark`
- 選手×日の既存の行は `.range()` の輪で全部読み（1日で1000行を超えうる）、値の変わった行だけを500行ずつ upsert する。既にあるのに今回の数に無い行は 0 で上書き
- その後に `racer_popularity_days` の行を書く（`computed_at` は比較から外す）。途中で失敗した日で止め、後の日へ進まない
- 1日ごとに `shouldStop()`。数える日が残る回は `incomplete: true` を返す（昼の回も動いて約3日半で追いつく）
- 一部のレースだけオッズが無い日（調査の手元の書き出しに、そういう日がある）: 直近7日の数え直しで入れば反映する。7日目にまだ欠けていれば、そのまま締めて `excluded` に理由ごとの数を残し、report に出す（オッズの欠けは後から埋まらない前提）
- 数えたレースが0の日: 前に1レース以上数えた日は書かずに error／昨日で未記録なら書かずに `incomplete`／2日以上前で同じ回のほかの日が数えられれば 0 と `excluded` を書いて先へ進み `alerts` に日付／どの日も数えられなければ error／前に0で書いた日は、また0でも error にしない
- live の回の後で最後に数えた日が2日以上前なら `alerts` に出す
- `scripts/lib/unchangedRows.js` の `NUMERIC_SCALES` に `racer_popularity_daily: { win_exp: 4, top3_exp: 4 }` を足す
- 時刻: 朝 08:20 JST（`20 23 * * *`）と昼 12:40 JST（`40 3 * * *`）。`vercel.json` の2行は承認を受けて足す
- 過去分は同じ処理が自分で追いつく。手で回す CLI は作らない

## 数え直し
- 数え方を変えるときは rule_version を上げる。全部の日が対象になり、1回14日ずつ古い順に書き直す。終わるまで新旧の数え方が混ざる。かかる回数は（対象の日数÷14）回で、1日2回なら94日で約4日、365日で約13日
- 7日より前の結果の訂正は、オーナーがその日の `racer_popularity_days.rule_version` を 0 にすれば、次の回が数え直す

## 読み書きの量（見積もり。実測していない）
- 夜: 7〜21日 × 約150レース。`trifecta_all` が1行数KBで、1回あたり数MB〜十数MB
- 書き: 1日あたり選手の行 数百〜900、日の行 1。1年で約30万行
- 画面: RPC 1回で6行（出走表）か1行（選手ページ）

## 確かめ（PR で verify にする）
PGlite に流し、当日の行を足さない・走の無い選手が runs=0・数え終えた日が無い／抜けがあると period が NULL・13人目は返さない・匿名は SELECT だけ。

## 適用の前
- 同じ名の表・関数が無い。マイグレーションの番号が `origin/master` の最大＋1
- `classifyStatement` で文ごとの区分を確かめる

## 適用の後
- 匿名で SELECT 可・INSERT 不可。`SELECT count(*) FROM racer_popularity_days;` → 0
- オーナーが `scrape_job_state` の job=`racer_popularity_record` を shadow → live にする

## live の後
- 日の行が 2026-09-29 から昨日まで欠けなく並ぶ
- `sum(wins)` と `sum(races)` が一致する（同着の分を除く）。日ごとの `sum(win_exp)` が races とほぼ同じ
- 6人分の読みで取る: `EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM public.get_racer_popularity_record(ARRAY[<6人の登録番号>], current_date);`
  主キーの索引だけで読めるかは、関数の本体の SELECT を同じ引数で直に EXPLAIN して見る

## 戻し
画面を戻した版が本番に出たことを確かめる → mode を off（`scrape_job_state` の行は残す）→ cron の行を外す →
`BEGIN; SET LOCAL lock_timeout='10s'; DROP FUNCTION IF EXISTS public.get_racer_popularity_record(integer[], date, integer); DROP TABLE IF EXISTS public.racer_popularity_daily, public.racer_popularity_days; COMMIT;`
表は元のデータから数え直せる。
