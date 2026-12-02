# 未審査の案。適用の根拠にしない

BOA-1745 の、人気×枠番ごとの着順の内訳を置く集計の表の案。マイグレーションは作り手が作らない（AGENTS.md 安全の3）。審査を経た後、窓口が番号を付けて PR にする。

## 審査（system-architect、2026-12-01）で直した所
- P1 返還艇・非完走艇が2・3着に入る穴: 完走が3艇未満だと rank1〜3 が非完走の艇で埋まる（scripts/lib/raceOutcomeFilters.js:22-27）。210 と同じに、refund_boats の艇と race_start_timings.finish_mark が 1〜6 以外の艇は着外に数える
- P1 使い方の線: 窓の全体で数えるので、過去のレースでは、そのレース自身の結果が入る（ADR-0111 決定3 と同じ型）。レース詳細では race_date > window_end のレース（当日・先）にだけ出す。ADR を1本足して決め、表の COMMENT にも書く
- P2 集計は 210 と同じ「月ごとの RPC（service_role だけ）」を JS から呼んで足す（scripts/lib/racerBoatReturnBaselineJob.js:63-73）。JS で全件を取らない
- P2 020 の delete→insert は手本にしない（insert の失敗を continue して成功で終わる、update-outcome-distribution.js:119-131）。36マスを0で埋めて全列の payload で upsert（upsertChangedRows）
- P2 主キーに scope を入れ、今は CHECK で national だけ（会場別を後で足すため）
- P2 窓は [今日−365, 昨日]。window_start は実際に数えた最も古い日
- P2 共通ラッパの0件の関門は rowsParsed を見るので、rowsParsed にレースの数を入れ、0なら error。report に「結果のあるレースのうちオッズがそろった割合」を出す
- P2 ポリシーは TO anon, authenticated・DROP POLICY IF EXISTS、service_role は SELECT/INSERT/UPDATE/DELETE、RPC の REVOKE/GRANT は1文ずつ
- P2 適用後の確認を「適用直後（0行）」と「live の後（36行）」に分ける

## SQL の案（番号は PR のとき origin/master の最大＋1）

```sql
SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.popularity_finish_distribution (
  scope         text        NOT NULL CHECK (scope = 'national'),
  popularity    smallint    NOT NULL CHECK (popularity BETWEEN 1 AND 6),   -- 締切時の単勝の人気。同じオッズの艇は、またがる順位に等分して数える
  boat_number   smallint    NOT NULL CHECK (boat_number BETWEEN 1 AND 6),  -- 枠番（艇番）
  boats         numeric(12,3) NOT NULL CHECK (boats >= 0),        -- 等分で小数になる
  first_count   numeric(12,3) NOT NULL CHECK (first_count >= 0),
  second_count  numeric(12,3) NOT NULL CHECK (second_count >= 0),
  third_count   numeric(12,3) NOT NULL CHECK (third_count >= 0),
  excluded_races jsonb      NOT NULL,                              -- 除いたレースの数を理由ごとに（欠場・票0・取り逃し）
  races         integer     NOT NULL CHECK (races > 0),
  window_start  date        NOT NULL,
  window_end    date        NOT NULL,
  window_days   integer     NOT NULL,
  rule_version  smallint    NOT NULL,
  last_updated  date        NOT NULL,
  computed_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, popularity, boat_number),
  CHECK (first_count + second_count + third_count <= boats),
  CHECK (window_end >= window_start)
);
COMMENT ON TABLE public.popularity_finish_distribution IS
  '締切時の単勝の人気×枠番ごとの着順の数（全国）。窓の全体で数えるので後の結果を含む。レース詳細では race_date > window_end のレースにだけ出す。率は持たない';

ALTER TABLE public.popularity_finish_distribution ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS popularity_finish_distribution_read ON public.popularity_finish_distribution;
CREATE POLICY popularity_finish_distribution_read ON public.popularity_finish_distribution
  FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT ON public.popularity_finish_distribution TO anon;
GRANT SELECT ON public.popularity_finish_distribution TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.popularity_finish_distribution TO service_role;

-- 窓 [p_from, p_to]（race_id の日付）。6艇の単勝がそろい（キー1〜6・全て>0）、不成立でなく結果のあるレース。
-- 着外: refund_boats の艇、または finish_mark が空でなく 1〜6 以外の艇（210 と同じ）
CREATE OR REPLACE FUNCTION public.compute_popularity_finish_distribution(p_from date, p_to date)
RETURNS TABLE (popularity smallint, boat_number smallint, boats numeric,
               first_count numeric, second_count numeric, third_count numeric,
               races bigint, excluded jsonb, first_date text, last_date text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  WITH res AS (  -- 結果のある、不成立でないレース
    SELECT rr.race_id, rr.rank1, rr.rank2, rr.rank3,
           COALESCE(rr.refund_boats, '{}'::smallint[]) AS refund
      FROM race_results rr
     WHERE rr.race_id >= to_char(p_from, 'YYYY-MM-DD')
       AND rr.race_id <  to_char(p_to + 1, 'YYYY-MM-DD')
       AND rr.rank1 IS NOT NULL
       AND rr.race_status IS DISTINCT FROM 'no_race'
  ), r AS (
    SELECT res.*, o.win_all FROM res LEFT JOIN race_odds_final o ON o.race_id = res.race_id
  ), odds AS (  -- object でない win_all は空にして jsonb_each の失敗を避ける
    SELECT r.race_id, kv.key::smallint AS b, kv.value::numeric AS odds
      FROM r, jsonb_each(CASE WHEN jsonb_typeof(r.win_all) = 'object' THEN r.win_all ELSE '{}'::jsonb END) kv
     WHERE kv.key ~ '^[1-6]$' AND jsonb_typeof(kv.value) = 'number'
  ), per AS (
    SELECT race_id, count(DISTINCT b) AS n, min(odds) AS mn FROM odds GROUP BY race_id
  ), full6 AS (
    SELECT race_id FROM per WHERE n = 6 AND mn > 0
  ), ex AS (  -- 除いたレースの数を理由ごとに（取り逃し・6艇そろわない・票0）
    SELECT jsonb_build_object(
             'no_odds',   count(*) FILTER (WHERE p.race_id IS NULL),
             'not_six',   count(*) FILTER (WHERE p.n < 6),
             'zero_odds', count(*) FILTER (WHERE p.n = 6 AND p.mn <= 0)) AS j
      FROM r LEFT JOIN per p ON p.race_id = r.race_id
  ), x AS (
    SELECT k.race_id, k.b,
           rank() OVER (PARTITION BY k.race_id ORDER BY k.odds)::smallint AS lo,
           count(*) OVER (PARTITION BY k.race_id, k.odds)::smallint AS ties,
           (k.b = ANY(r.refund)
             OR (st.finish_mark IS NOT NULL AND st.finish_mark <> '' AND st.finish_mark !~ '^[1-6]$')) AS unranked,
           r.rank1, r.rank2, r.rank3
      FROM odds k
      JOIN full6 f ON f.race_id = k.race_id
      JOIN r ON r.race_id = k.race_id
      LEFT JOIN race_start_timings st ON st.race_id = k.race_id AND st.boat_number = k.b
  ), w AS (  -- 同じオッズの艇は、またがる順位（lo〜lo+ties−1）に 1/ties ずつ数える
    SELECT x.*, g.pop::smallint AS pop, 1.0 / x.ties AS wt
      FROM x, generate_series(x.lo, x.lo + x.ties - 1) g(pop)
  )
  SELECT pop, b, sum(wt),
         COALESCE(sum(wt) FILTER (WHERE NOT unranked AND rank1 = b), 0),
         COALESCE(sum(wt) FILTER (WHERE NOT unranked AND rank2 = b), 0),
         COALESCE(sum(wt) FILTER (WHERE NOT unranked AND rank3 = b), 0),
         (SELECT count(*) FROM full6)::bigint,
         (SELECT j FROM ex),
         min(min(left(race_id, 10))) OVER (),
         max(max(left(race_id, 10))) OVER ()
    FROM w
   GROUP BY pop, b
$$;
REVOKE ALL ON FUNCTION public.compute_popularity_finish_distribution(date, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_popularity_finish_distribution(date, date) FROM anon;
REVOKE ALL ON FUNCTION public.compute_popularity_finish_distribution(date, date) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.compute_popularity_finish_distribution(date, date) TO service_role;
```

## 数え方の審査（data-scientist、2026-12-01）で直した所
- 同じオッズは「2,2,4」でなく、またがる順位に等分（0.5 ずつ等）。2,2,4 だと3番・5番人気のマスが系統的に痩せる。そのため数の列は numeric
- 除いたレースの数を理由ごとに残す（excluded_races）。6艇そろわない約7%の偏りを見るため
- races は full6 の行数（6艇そろったレースの数）。2026-12-02 に PGlite（作業用の一時スクリプト、本番に接続しない）で関数の作成と6レースの例（同じオッズ・返還艇が3着・欠場・票0・取り逃し・不成立）を確かめた: races=2、Σboats=12、Σfirst=2、Σthird=1（返還艇を数えない）、excluded={no_odds:1,not_six:1,zero_odds:1}。repo の verify はマイグレーションの PR で足す
- 12/02 の ADR 審査で直した所: x の後の余分な `)`（構文エラー）。excluded_races の材料は RPC の列 excluded（no_odds・not_six・zero_odds）で返し、書き手が月ごとにキーごとに足す。1か月に6艇そろうレースが0なら行が返らず excluded も返らないので、その月は書き手が races=0 として扱い、全体の races=0 なら error

## 書き手（JS、マイグレーションの後の PR）
- monthRanges（src/pure/racerHistoryWindow.js:31）で月ごとに呼んでマスごとに足す。打ち切られたら書かない
- 36マスを0で埋め、upsertChangedRows（onConflict scope,popularity,boat_number）で全列の payload にして書く
- excluded_races は RPC の列 excluded をキーごとに足す
- p_to ≤ JST の昨日を純関数で検査し、違えば error で書かない（ADR-0115 決定2、手動の CLI も同じ）。window_end は渡した p_to をそのまま書く
- rowsParsed にレースの数、races=0 なら error。report にオッズがそろった割合と所要時間
- 共通ラッパ createScrapeCronHandler、registry に行、時刻は kfile-sync の後（07:30・12:30 JST）

## 試験
PGlite にこのファイルを流す verify（210 と同じ形）。入れるデータ: 同じオッズ・票0・欠場（キー5つ）・返還艇が3着を埋める・転覆が3着を埋める・不成立。見る不変量: Σfirst = races、艇ごとの Σboats = races。

## 手順
1. 事前: 使い方の線の ADR。窓口が本番の読み取りで1か月分の本文を EXPLAIN ANALYZE（上限 8秒、目安 2秒以下は根拠なし）。365日の所要は1か月 0.5〜1秒×13回の推測で未測
2. マイグレーションの PR → オーナーの db-apply（関数・REVOKE を含むので heavy）
3. 適用直後の確認（読み取り）:
```sql
SELECT relrowsecurity FROM pg_class WHERE oid = 'public.popularity_finish_distribution'::regclass;  -- true
SELECT has_table_privilege('anon','public.popularity_finish_distribution','SELECT'),
       has_table_privilege('anon','public.popularity_finish_distribution','INSERT'),
       has_table_privilege('authenticated','public.popularity_finish_distribution','UPDATE'),
       has_table_privilege('service_role','public.popularity_finish_distribution','INSERT');  -- t,f,f,t
SELECT has_function_privilege('anon','public.compute_popularity_finish_distribution(date,date)','EXECUTE'),
       has_function_privilege('service_role','public.compute_popularity_finish_distribution(date,date)','EXECUTE');  -- f,t
SELECT count(*) FROM public.popularity_finish_distribution;  -- 0（36 になるのは live の後）
```
4. shadow の後: last_report でレースの数・オッズがそろった割合・所要時間
5. live の後:
```sql
SELECT count(*), max(races), sum(first_count), sum(boats)/6 FROM public.popularity_finish_distribution WHERE scope='national';  -- 36, R, R, R
SELECT min(window_end), max(window_end), max(last_updated) FROM public.popularity_finish_distribution;  -- min=max=昨日（JST）、last_updated=今日
```

## 戻し
画面の PR を戻して定時で出たのを確かめる → mode を off → cron の行を外す →
`BEGIN; SET LOCAL lock_timeout='10s'; DROP FUNCTION IF EXISTS public.compute_popularity_finish_distribution(date, date); DROP TABLE IF EXISTS public.popularity_finish_distribution; COMMIT;`
表は集計で作り直せるので失うデータは無い。画面は、空の表は「まだ無い」で出さず、表が無い・権限のエラーは失敗として出す（失敗を「データなし」にしない）。
