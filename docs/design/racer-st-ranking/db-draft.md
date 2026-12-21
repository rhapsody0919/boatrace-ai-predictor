# 選手どうしの ST の順位表（DB の変更の案）

> **未審査の案。適用の根拠にしない。** マイグレーションは作り手が作らない（AGENTS.md 安全の3）。この案を審査に通したうえで、人がマイグレーションの PR を作り、オーナーが db-apply で当てる。`vercel.json` の crons の行と、共通ラッパの mode を live にする作業も人の手で行う（安全の4）。

## 目的
選手どうしの ST 指標（トップスタート率・平均ST・相手との差）の順位表を出す（オーナーの依頼 2026-12-10）。窓は直近90走（[analysis/window-n.md](analysis/window-n.md)）。

全選手の集計は画面からはできない。`run_facts` は RLS で1トランザクションに1選手しか通さず、anon が直に読むと0行（ADR-0113 決定1）。1600人分を RPC で毎回数えるのも重い（claude_ro で 200人分が約6秒、anon の statement_timeout は3秒）。

## 置き場の比較
| 案 | 判定 | 理由 |
|---|---|---|
| A 新しい小さな表（1選手1行）＋毎朝の Vercel Cron（共通ラッパ）が RPC を選手の番号の帯ごとに呼んで upsert | **採る** | racer_boat_return_baseline（210）と同じ型。ADR-0066 改訂1（DB 内の集計も Vercel Cron）・ADR-0104 決定2（率でなく件数を持つ） |
| B 既存の top_start_stats（025）に足す | 採らない | 会場×枠番の粒度で、選手の軸が無い |
| C 画面が RPC で都度数える | 採らない | 全選手で数秒。anon の3秒を超える |
| D src/data の静的 JSON | 採らない | 毎日の更新が人の手になる（ADR-0068 の却下3） |

## 表（案）`racer_st_ranking`
1選手1行。率・区間・順位は持たず、読み手の純関数（`src/pure/racerStRanking.js`、案）が件数から出す。

| 列 | 型 | 中身 |
|---|---|---|
| racer_id | integer PK | 登録番号 |
| racer_class | text | 窓の最新の走の級（run_facts.racer_class） |
| window_runs | smallint | 窓の走数（欠場を除く、最大 p_window） |
| ranked_runs | smallint | その中で ST の順位が付いた走（F・L・ST 欠けを除く）＝率・平均の母数 |
| top_count | smallint | トップST（rank()=1）の走 |
| rank_sum | integer | ST 順位の合計 |
| st_sum | numeric(9,2) | ST の合計 |
| st_sumsq | numeric(10,4) | ST の二乗の合計（平均ST のぶれ幅（95%）を出す。モック v2 の承認で、平均ST・相手との ST の差にも帯を出すため） |
| rel_sum | numeric(10,4) | 相手との差（相手の平均 − 自分）の合計 |
| rel_sumsq | numeric(11,6) | 相手との差の二乗の合計（同上） |
| rel_runs | smallint | 相手が1艇以上いた走 |
| course1_runs | smallint | 順位の付いた走のうち1コースの走（「1コースの割合」の列） |
| window_start・window_end | date | 窓の最古・最新の走の日（実測。CHECK window_end >= window_start） |
| window_size | smallint | 数えた窓の大きさ（p_window。今は90） |
| rule_version | smallint | 数え方を変えたら上げる |
| last_updated | date | 値が変わった日 |
| computed_at | timestamptz | 既定 now() |

- CHECK: ranked_runs <= window_runs、top_count <= ranked_runs、rel_runs <= ranked_runs
- RLS 有効。anon・authenticated に SELECT だけ GRANT、ポリシーは USING (true)。076 以降は既定で権限を剥がすので GRANT を明示する。書き手は service_role だけ
- 表に載せるかの線（90走そろう・窓が365日以内）は読み手が決める。表は窓の事実だけを持つ（線を変えても DB を変えない）
- 1年走っていない選手の行は残るが、window_end が古いので読み手が外す。消さない（消す処理を足さない）

### 使い道の限り
窓の走の ST と順位だけで、窓の後の結果は入らない。それでも「直近90走の通算」なので、レース詳細・予想の事前の判定には使わない（その日のレースが窓に入る）。表の COMMENT に書く。

## 集計の RPC（案）`compute_racer_st_ranking(p_racer_from int, p_racer_to int, p_since date, p_until date, p_window int)`
- 定義は `src/pure/racerStartMetrics.js` と一字一句そろえる: 同じレースの艇のうち、ST が 0 以上 1 未満・F でない（is_flying と着欄の両方）・着欄が F/L/欠でない艇だけを rank()（同タイムは同順位、0.00 は数える、着欄が NULL は順位を付ける）
- 窓の母数は選手ページ（`src/services/racerRaceHistoryRows.js:84` の `isUsableRaceResult`）とそろえる: race_facts を JOIN し、`has_result`（rank1 がある）かつ `race_status <> 'no_race'` のレースで、欠場を除いた新しい順の p_window 走。**row_number の前に絞る**（run_facts は `[昨日, 明日)` を組み立てるので、朝には今日のまだ走っていない出走の行がある。raceFactsMainJob.js:35）
- 日付は `race_date` でなく `race_id` の文字で絞る。索引 `run_facts_racer_race_idx (racer_id, race_id)` の2列目が効き、2019年からの全走を表から読まずに済む
- 範囲 [p_racer_from, p_racer_to] の選手の窓の走を先に決め、そのレースの艇だけで順位を付ける。全レースを並べない
- st_sum は小数2桁・st_sumsq は4桁・rel_sum は4桁・rel_sumsq は6桁に丸めて返す（表の numeric の桁とそろえ、値の変わらない行を書かないため）
- STABLE・SECURITY INVOKER、service_role だけに EXECUTE。REVOKE と GRANT は1関数1文（verify-migration-rls）。service_role は `rolbypassrls = true`（claude_ro で pg_roles を読んで確かめた、2026-12-10）なので run_facts の RLS を通る
- 8秒の打ち切り（authenticator、docs/knowledge/db-operations.md 54行目）を避けるため、Node 側が登録番号の帯 100 ずつ呼ぶ
- 所要（claude_ro、本文に値を入れた EXPLAIN ANALYZE、2026-12-10 23時）: 一番人の多い帯 4400〜4499（90人・窓 8,030走）で Execution Time 394ms。race_date で絞っていた最初の案は帯 4000〜4099 で 1.39秒
- 本番は PG17。LANGUAGE sql の関数は引数の値を使わない一般の計画で回る疑いがある（確度中）。`EXPLAIN (GENERIC_PLAN)` は ro-query の拡張プロトコルで引数の束ねに当たって測れなかった。**適用前に、人が SQL エディタで `PREPARE`＋`SET LOCAL plan_cache_mode = force_generic_plan`＋`EXPLAIN (ANALYZE, BUFFERS) EXECUTE` を帯 44 で測る**。4秒を超えたら plpgsql の `RETURN QUERY EXECUTE … USING` に替える（4秒は8秒の半分の目安、根拠なし）

## Cron（案）
- `api/cron/racer-st-ranking.js` を `createScrapeCronHandler` に載せる。実装は `scripts/lib/racerStRankingJob.js`
- UTC 21:10（JST 06:10）と取り直しの UTC 21:40（JST 06:40）。直す後の読みは軽いので朝の混む時間でもよい
- p_since は今日 − 365日、p_until は昨日、p_window は 90。窓の始まりは直書きしない
- 数える前の歯止め（どちらも足りなければ書かずに throw）
  - `checkRunFactsCoverWindow`（scripts/lib/factsWindowGuard.js）を until＝昨日で呼ぶ（今日の出走を入れると、出走表の取り込みの遅れで偽の失敗になる）
  - 昨日1日について、race_facts の has_result の件数と race_results の rank1 が NULL でない件数をそろえる（race_facts_main が止まると昨日の行は ST・着が空のまま件数だけそろい、昨日のレースが黙って窓から落ちるため）
- 帯の上下は毎回データから出す（racer_profiles か窓の run_facts の racer_id の最小・最大）。2538〜5497 を直書きしない。帯は直列に呼ぶ（Promise.all で並べない）
- 1つの帯の返りが1000行に届いたら throw（RETURNS TABLE も1000行で黙って切れる、db-operations.md）。帯の1つが失敗したら書かずに throw
- 返る行が0、または ranked_runs の合計が0ならエラー（期待は0でない）
- 書き込みは `upsertChangedRows` に `{ onConflict: "racer_id", keyColumns: ["racer_id"], chunkColumn: "racer_id", chunkSize: 100, fullPageRows: 1000, failOnFetchError: true, ignoreColumns: ["last_updated"] }` を渡す（chunkColumn の既定は race_id で、この表では読みが失敗して全行の書き込みに倒れる。unchangedRowsUpsert.js:102）。`NUMERIC_SCALES.racer_st_ranking = { st_sum: 2, st_sumsq: 4, rel_sum: 4, rel_sumsq: 6 }` を足す（unchangedRows.js:35）。computed_at は payload に入れない。全行が同じキーを持つ（racer_class は undefined でなく null）
- 書き込みは1000行ずつに分かれ、2つ目の塊の失敗で一部だけ新しくなりうる。行は選手ごとに閉じているので害は小さい。report に written と total を出す
- 共通ラッパは最初の起動で scrape_job_state に mode='off' の行を作る。live にするのはオーナー
- レジストリ `racer_st_ranking: { kind: "daily", targetTimeJst: "06:10", leaseSec: 300, maxDurationSec: 300 }`
- 日次の表なので `api/_lib/sbRelay.js` の `RELAY_TABLES` に `racer_st_ranking: "daily"` を足す（ADR-0116 段2）

## 画面の側（案）
- `src/services/racerQueries*.js` に `getRacerStRanking()`。行は約1600で 1000 を超えるので `.range()` の輪で全部取る。名前は `racer_profiles`（既存の `getAllRacersLite`）と racer_id でつなぐ
- 読み手（`src/pure/racerStRanking.js`）は、window_size=90・rule_version が今の版・window_runs >= 90・window_start >= 今日 − 365日の行だけを載せる（rule_version を上げた後、走らない選手の古い版の行が残るため）
- 級の絞り込みは racer_class（窓の最新の走の級）を使う。期の替わり（1月・7月）の直後は古い級のままになるので、racer_profiles の今の級と食い違う間は今の級を使うか、モックの承認で決める
- `summarizeStartMetrics` の窓は30の直書き（src/pure/racerStartMetrics.js:23）。窓の大きさを引数にし、読み手と verify が同じ窓の選び方を使う
- 失敗はサービスが throw。表が無い（適用前・DROP の後）ときの答えは PGRST205/42P01 で、`isPermissionDeniedError`（42501）では分けられない。どちらも失敗として `DataFetchError` を出す
- 0行のとき（適用した後、live の前）は「まだ集計していない」を出す（0人の順位表にしない）
- window_end の最大が2日以上古ければ「◯月◯日のレースまで」を目立たせる
- withCache の鍵は `racer-st-ranking-v1`
- **画面の PR は live になって行がそろった後に出す**

## 適用と戻しの手順（案）
1. 事前（読み取りだけ、claude_ro）: docs/reference/data-readers.md に同じ名前が無いか。帯 44 の一般の計画の所要（上の RPC の節）。5人で、選手ページの純関数（窓 90）と RPC の件数が一致するか（昨日走った選手と、中止のレースがあった選手を入れる）。マイグレーションの番号は PR を作るときの origin/master の最大＋1
2. 書き込み: マイグレーション（人の PR）→ オーナーの db-apply → vercel.json の crons の行（人の PR）・registry・NUMERIC_SCALES・RELAY_TABLES の PR → mode を shadow で1回（report の ms・行数・changedColumns）→ live（オーナー）→ 2回目の実行を確かめる → 画面の PR
3. 事後: anon の SELECT が true・INSERT が false。`has_function_privilege('anon', 'public.compute_racer_st_ranking(integer,integer,date,date,integer)', 'EXECUTE')` が false。prosecdef が false、proconfig が search_path だけ。relrowsecurity が true、pg_policies が1行。行は約1,660（直近1年に走った人数）。window_end の最大が昨日。2回目の書き込みの数は前日に走った人数ほどで、changedColumns に last_updated・rel_sum が並ばない。anon のキーの REST で行が返る
4. 戻し: crons の行を外す → 画面を「出せない」の表示に戻す → `DROP FUNCTION` → `DROP TABLE`。表の行は作り直せるので退避は要らない

## ADR
新しい ADR は要らず、ADR-0113 に追記1節（system-architect、2026-12-10）。決定4 は facts の集計を「会場・全国の件数の表」に持つとしており、全選手の行を持つ選手ごとの表を匿名に読ませる形は書かれていない。rel_sum は他の艇の ST から作った値を含む。追記に、表の形（件数と合計だけ、走ごとの値は持たない）、ADR-0104 の件数の表と同じ開き方、使い道の限り（窓にその日のレースが入るので事前の判定に使わない、ADR-0111 決定3 と同じ）を書く。オーナーの確かめが要るかは窓口が判断する

## verify（PGlite）
- マイグレーションのファイルを2回流す。`CREATE ROLE service_role BYPASSRLS` で呼ぶ。BYPASSRLS の無い役では0行になり、job が止まることも確かめる。anon で RPC を呼ぶと 42501
- 場面: 同タイム、0.00、is_flying が true で着欄が空、'L' で ST がある、欠場は窓の枠を食わない、今日の未走（has_result が false）と no_race は窓に入らない、p_window を超える走、p_since より前の走、順位の付く艇が自分だけ（rel に入れない）、racer_id が NULL の艇も他の艇の順位には入る、最新の走の racer_class が NULL
- RPC の件数と `raceStStanding` を足した件数が一致すること
- job の側は別の verify: 帯の失敗で書かない、返りが1000行なら止める、全行のキーがそろう、ignoreColumns と scales を渡す

## 未検証
- 一般の計画（関数として呼んだとき）の所要時間
- 期の替わりの直後の racer_class と racer_profiles の級のずれの大きさ
- 載せる線の365日と、分析（window-n.md）の直近400日の違い。載る人数は直近1年の線で数え直した（1,584人、2026-12-10）

## SQL（そのまま流せる形。窓口がマイグレーションの PR に写す）
同じ PR に `scripts/maintenance/verify-racer-st-ranking-sql.js` を足し、マイグレーションのファイルを PGlite で2回流して、試験データで RPC の件数と `src/pure/racerStartMetrics.js` の `raceStStanding` を足した件数が一致することを確かめる。

```sql
-- 選手どうしの ST の順位表（docs/design/racer-st-ranking/db-draft.md、未審査の案）
CREATE TABLE IF NOT EXISTS public.racer_st_ranking (
  racer_id      integer      PRIMARY KEY,
  racer_class   text,
  window_runs   smallint     NOT NULL CHECK (window_runs > 0),
  ranked_runs   smallint     NOT NULL,
  top_count     smallint     NOT NULL,
  rank_sum      integer      NOT NULL,
  st_sum        numeric(9,2) NOT NULL,
  st_sumsq      numeric(10,4) NOT NULL,
  rel_sum       numeric(10,4) NOT NULL,
  rel_sumsq     numeric(11,6) NOT NULL,
  rel_runs      smallint     NOT NULL,
  course1_runs  smallint     NOT NULL,
  window_start  date         NOT NULL,
  window_end    date         NOT NULL,
  window_size   smallint     NOT NULL,
  rule_version  smallint     NOT NULL,
  last_updated  date         NOT NULL,
  computed_at   timestamptz  NOT NULL DEFAULT now(),  -- 行を最初に作った時刻（更新では変わらない）
  CHECK (window_end >= window_start),
  CHECK (ranked_runs <= window_runs AND top_count <= ranked_runs AND rel_runs <= ranked_runs AND course1_runs <= ranked_runs)
);

COMMENT ON TABLE public.racer_st_ranking IS
  '選手どうしの ST の順位表。1選手1行で、欠場を除いた直近 window_size 走のトップST・ST順位・ST・相手との差の件数と合計（率は持たない、src/pure/racerStRanking.js が出す）。その日のレースが窓に入るので、レース詳細・予想の事前の判定には使わない（docs/design/racer-st-ranking/db-draft.md）';

ALTER TABLE public.racer_st_ranking ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS racer_st_ranking_read ON public.racer_st_ranking;
CREATE POLICY racer_st_ranking_read ON public.racer_st_ranking
  FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.racer_st_ranking FROM anon;
REVOKE ALL ON public.racer_st_ranking FROM authenticated;
GRANT SELECT ON public.racer_st_ranking TO anon;
GRANT SELECT ON public.racer_st_ranking TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.racer_st_ranking TO service_role;

-- 登録番号 [p_racer_from, p_racer_to] の選手の、[p_since, p_until] の走のうち、結果のある（has_result）不成立でない（race_status<>'no_race'）
-- レースで、欠場を除いた新しい順の p_window 走（選手ページの isUsableRaceResult と同じ母数）。日付は race_id の文字で絞る（索引 (racer_id, race_id) の2列目が効く）。
-- 順位は src/pure/racerStartMetrics.js の raceStStanding と同じ: ST 0 以上 1 未満・F でない・着欄が F/L/欠でない艇だけを rank()
CREATE OR REPLACE FUNCTION public.compute_racer_st_ranking(p_racer_from integer, p_racer_to integer, p_since date, p_until date, p_window integer)
RETURNS TABLE (
  racer_id integer, racer_class text, window_runs bigint, ranked_runs bigint, top_count bigint, rank_sum bigint,
  st_sum numeric, st_sumsq numeric, rel_sum numeric, rel_sumsq numeric, rel_runs bigint, course1_runs bigint, window_start date, window_end date
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH mine AS (
    SELECT f.race_id, f.racer_id, f.racer_class, f.race_date, f.course,
           row_number() OVER (PARTITION BY f.racer_id ORDER BY f.race_id DESC) AS k
      FROM run_facts f
      JOIN race_facts rf ON rf.race_id = f.race_id
     WHERE f.racer_id BETWEEN p_racer_from AND p_racer_to
       AND f.race_id >= to_char(p_since, 'YYYY-MM-DD')
       AND f.race_id < to_char(p_until + 1, 'YYYY-MM-DD')
       AND rf.has_result
       AND rf.race_status IS DISTINCT FROM 'no_race'
       AND coalesce(f.finish_mark, '') <> '欠'
  ), win AS (
    SELECT * FROM mine WHERE k <= p_window
  ), fld AS (
    SELECT g.race_id, g.racer_id, g.start_timing AS st,
           rank() OVER (PARTITION BY g.race_id ORDER BY g.start_timing) AS r,
           count(*) OVER (PARTITION BY g.race_id) AS n,
           sum(g.start_timing) OVER (PARTITION BY g.race_id) AS s
      FROM run_facts g
     WHERE g.race_id IN (SELECT race_id FROM win)
       AND g.start_timing >= 0 AND g.start_timing < 1
       AND coalesce(g.is_flying, false) = false
       AND coalesce(g.finish_mark, '') NOT IN ('F', 'L', '欠')
  )
  SELECT w.racer_id,
         (array_agg(w.racer_class ORDER BY w.k))[1] AS racer_class,
         count(*) AS window_runs,
         count(fl.st) AS ranked_runs,
         count(*) FILTER (WHERE fl.r = 1) AS top_count,
         coalesce(sum(fl.r), 0) AS rank_sum,
         round(coalesce(sum(fl.st), 0), 2) AS st_sum,
         round(coalesce(sum(fl.st * fl.st), 0), 4) AS st_sumsq,
         round(coalesce(sum((fl.s - fl.st) / (fl.n - 1) - fl.st) FILTER (WHERE fl.n >= 2), 0), 4) AS rel_sum,
         round(coalesce(sum(((fl.s - fl.st) / (fl.n - 1) - fl.st) ^ 2) FILTER (WHERE fl.n >= 2), 0), 6) AS rel_sumsq,
         count(*) FILTER (WHERE fl.n >= 2) AS rel_runs,
         count(*) FILTER (WHERE fl.st IS NOT NULL AND w.course = 1) AS course1_runs,
         min(w.race_date) AS window_start, max(w.race_date) AS window_end
    FROM win w
    LEFT JOIN fld fl ON fl.race_id = w.race_id AND fl.racer_id = w.racer_id
   GROUP BY w.racer_id
$$;

COMMENT ON FUNCTION public.compute_racer_st_ranking(integer, integer, date, date, integer) IS
  '選手どうしの ST の順位表の件数を、登録番号の帯ごとに数える。書き手（Vercel Cron、service_role）が帯100ずつ呼んで racer_st_ranking に upsert する';

REVOKE ALL ON FUNCTION public.compute_racer_st_ranking(integer, integer, date, date, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_racer_st_ranking(integer, integer, date, date, integer) FROM anon;
REVOKE ALL ON FUNCTION public.compute_racer_st_ranking(integer, integer, date, date, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.compute_racer_st_ranking(integer, integer, date, date, integer) TO service_role;
```
