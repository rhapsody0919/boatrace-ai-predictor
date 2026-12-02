# race_facts に返還艇（refund_boats）を足す（DB の変更の案）

> **未審査の案。適用の根拠にしない。** マイグレーションは作り手が作らない（AGENTS.md 安全の3）。人がマイグレーションの PR に写し、オーナーが db-apply で当てる。system-architect の審査（2026-12-03）は「直して進める」。P1 1件・P2 4件・P3 3件をこの版で直した。

## 目的
レーン F の A（前集計の書き手の読みを facts に替える、docs/design/past-data-backfill/plan.md §7、ADR-0113）は、2026-12-03 の時点で3族が残る。3族とも、返還艇の枠番（`race_results.refund_boats`）を読んで、着の位置にいる返還艇を「その着の艇なし」として飛ばす（`placedRanks`、BOA-579）。race_facts にはこの列が無いので、値を変えずに facts へ替えられない。

| 前集計の表 | 部品 | 書き手 | 窓 | 返還艇の使い方 |
|---|---|---|---|---|
| outcome_distribution | R-55・V-49・T-01 | scripts/daily/update-outcome-distribution.js | 90日 | `aggregateOutcomeDistribution` が 1〜3着の返還艇を飛ばす |
| nige_outcome_distribution | T-04 | scripts/daily/update-nige-outcome-distribution.js | 90日 | 同上 |
| venue_grade_boat_stats | T-09 | scripts/daily/calculate-venue-grade-stats.js | 2026-02-04〜 | `placedRanks`（グレードの差は下の「この案の外」） |

3族とも窓は本体の期間（2025-12-03〜）の中で、kb の期間は読まない。

## 方針
- **列を1つ足す**: `race_facts.refund_boats smallint[]`。NULL を許し、既定値なし。
  - 本体（era='main'）は `race_results.refund_boats` をそのまま写す。意味は 078 と同じ: 昇順の枠番、返還が無ければ `'{}'`、NULL は未判定。
  - kb（era='kb'）は NULL。kb_archive_* に返還艇の列は無く、kb の race_status も NULL（raceFactsKb.js）。3族は kb を読まないので困らない。
- **run_facts の着欄から導く道は採らない**:
  - 本体の refund_boats は結果ページの分類（`classifyRaceStatus`）から入る値で、着欄（F・L・欠）との一致は確かめていない。
  - 導く規則を作ると、それ自体が数え方の新しい定義になる（値が変わりうる）。
- **既存の関数・RLS・GRANT は変えない**:
  - 選手の RPC（212・213 の `get_racer_runs` 等）は `to_jsonb(f)` でレースの列を全部返すので、新しい列は関数を直さずに出る（1レースに短い配列1つ）。
  - 表の単位の GRANT と RLS が新しい列にも効く（docs/design/data-gaps/db-draft.md と同じ）。

## SQL の案

```sql
-- M1: 列を足す（NULL 可・既定値なしなので、カタログだけの変更で表の書き直しは起きない）。
-- ACCESS EXCLUSIVE の錠を取るので、長い読みの後ろで待って匿名の読みを止めないよう lock_timeout を置く（215 と同じ）
SET LOCAL lock_timeout = '10s';
ALTER TABLE public.race_facts ADD COLUMN IF NOT EXISTS refund_boats smallint[];
COMMENT ON COLUMN public.race_facts.refund_boats IS
  '返還艇の枠番（昇順、返還なしは空配列、NULL は未判定または kb）。本体は race_results.refund_boats の写し（078）';
```

CHECK 制約は付けない。race_results 側にも無く、写しなので元と同じ値の幅にとどめる。

当てる時刻: race_facts_main の起動（`*/30`）の合間で、kb の CLI が止まっている間（215 と同じ）。

## 書き手の変更（適用の後、3段の PR。#3935 → #3936 と同じ型）
1. **マイグレーションの PR**（人）: M1 の SQL と、`scripts/maintenance/verifyData/race-facts-migration-files.js` にその SQL の export を足す。
2. **verify の準備の PR**: PGlite で `RACE_FACT_COLUMNS` を INSERT する verify 5本に、新しい SQL を流す行を足す。
   - 5本: verify-race-facts-main-rows・kb-rows・wind-sector-rows・field-gender・course-baseline-facts
   - 列を足す前に流しておかないと、書き手の PR で PGlite が列を知らずに落ちる
   - 既存の verify を変えるので、H5 の分類器に当たるかは未確定（data-gaps/db-draft.md と同じ）
3. **書き手の PR**: 下の変更と、版の値を直に書いた期待値2本（verify-race-facts-kb-rows.js・verify-race-facts-wind-sector-rows.js の `RACE_FACTS_RULE_VERSION` 4）。
   - 列の並び: verify-race-facts-main-rows.js は `Object.keys(row)` が `RACE_FACT_COLUMNS` と順まで一致することを見る。main と kb の組み立てで、同じ位置（`race_status` の後）に足す。

書き手の変更の中身:
- `scripts/lib/raceFactsMain.js` の `resultColumns` に `refund_boats: orNull(r.refund_boats)` を足す。race_results は `*` で読んでいる（raceFactsMainJob.js 116行）ので、読みは変えなくてよい。
- `scripts/lib/raceFactsKb.js`: `RACE_FACT_COLUMNS` に `refund_boats`、`buildKbRaceFact` は `refund_boats: null`。`RACE_FACTS_RULE_VERSION` を 4 → 5 に上げる。
- 古い版との互換:
  - Vercel の Cron は本番のデプロイ1つだけで動く。古い版と新しい版が同時に書くことは無く、マージから配備（ADR-0106 の定時）までは古い版だけが書く。
  - 古い版は refund_boats を payload に入れないので、ON CONFLICT DO UPDATE でもこの列を触らない（`upsertChangedRows` の `diffRows` は payload に無い列を既存の値でそろえる）。新しく入れる行は NULL になる。壊れはしない。
  - 1回の upsert の中で、列の集合が違う行を混ぜない（PostgREST のバルク upsert は、欠けたキーを NULL で埋める）。書き手は全行を同じ組み立て関数で作るので混ざらない。
- 版を 5 に上げると、`diffRows` が rule_version の差を拾い、main の全行が一度書き直される。kb の約37万行は、次に kb の CLI を流したときに書き直される。kb の refund_boats は NULL のままで差は無いので、流し直しは要らない。

## 埋め戻し
- main 層を書き直す道は、race_facts_main の Cron だけ。`scripts/maintenance/race-facts-backfill.js` は `--era=kb` 以外を拒む。
  - 前日と当日は、30分ごとの起動が書き直す。
  - 古い半月は、夜（JST 01〜05時）の起動が1回に1つずつ書き直す（raceFactsMainJob.js の cursor）。1晩で8つ、本体の期間は約25の半月なので、約3夜かかる（推定、実測していない）。
  - 急ぐなら、main を書く CLI を別の PR で作る。
- 事前の確かめ（読み取り、適用の前）:
  - `scrape_job_state` の `job='race_facts_main'` が `mode='live'` で、cursor が進んでいる。shadow のままだと何も書かない（api/cron/race-facts-main.js の頭の注釈）。
  - 本体の期間の race_results.refund_boats の NULL の件数を、`rank1 IS NOT NULL` で分けて数える。事後の比べの基準にする。078 の埋め戻しが本体の期間を覆うかは確かめていない。
- 埋まったかは NULL の数で決めない。race_results の NULL（078 の「未判定」）は写しても NULL のままで、「NULL が0」は永久に通らない。版を上げた後の「窓の main の行が全部 `rule_version >= 5`」で、書き直しが済んだと確かめる。
- 事後の確かめ（読み取り、適用の後）:
  - 型: 期待は `smallint[]`・false。`ADD COLUMN IF NOT EXISTS` は、同じ名前で別の型の列があると黙って通るため。

    ```sql
    SELECT format_type(atttypid, atttypmod), attnotnull FROM pg_attribute
    WHERE attrelid = 'public.race_facts'::regclass AND attname = 'refund_boats' AND NOT attisdropped;
    ```

  - 写しと版: 期待は `old_version`・`differ` が0、`null_copied` が事前に数えた race_results の NULL の件数と同じ。

    ```sql
    SELECT count(*) FILTER (WHERE f.rule_version < 5) AS old_version,
           count(*) FILTER (WHERE f.refund_boats IS DISTINCT FROM r.refund_boats) AS differ,
           count(*) FILTER (WHERE f.refund_boats IS NULL) AS null_copied
    FROM race_facts f JOIN race_results r USING (race_id)
    WHERE f.era = 'main';
    ```

## 試験（審査の後、PR に付ける verify の案）
- PGlite: 212・213・215 を流した後に M1 を2回流しても落ちない。列が smallint[] で NULL を許す。
- 組み立て: `buildMainRaceFact` の refund_boats が race_results と同じになる（`'{}'`・`{3}`・`{2,5}`・NULL の4場面）。kb は NULL。
- 3族の切り替えの PR（別々、1族1PR）では、それぞれ同じ場面を古い読みと facts の読みに入れ、出す表の行が一致することを確かめる（#3918・#4027 と同じ型）。

## 適用と戻し
- **順**:
  1. M1 を当て、事後の確かめで型を見る。依存は無く、単独で当ててよい
  2. verify の準備の PR → 書き手の PR をマージし、定時の配備を待つ
  3. 約3夜の書き直しの後、事後の確かめで写しと版を見る
  4. 2族（outcome_distribution・nige_outcome_distribution）の切り替えの PR を1族ずつ出す
     - 歯止めは `checkFactsCoverWindow` に加え、窓の main の行が全部 `rule_version >= 5` であることを数える
     - 90日分を fetchAll と `.order("race_id")` で読み、1000行で切らない
- **順の理由**: 書き手が先だと、race_facts_main は存在しない列への書き込み（42703）で止まる（data-gaps/db-draft.md と同じ）。
- **戻し**: 書き手の PR を戻し、Vercel の本番のデプロイの sha が revert を含むのを確かめてから、`SET LOCAL lock_timeout = '10s'; ALTER TABLE public.race_facts DROP COLUMN IF EXISTS refund_boats;`。
  - 新しい書き手が動いたまま DROP すると、`fetchExistingRows` の select が 42703 で落ちる。`failOnFetchError` で書かずに止まるので黙っては壊れないが、cron が止まる。
  - 戻すと版が 5 → 4 に戻り、main の全行がもう一度書き直される。
  - 3族の切り替えの後に戻すなら、3族を先に戻す。
  - `get_racer_runs` の出力から列が消えるが、画面はこの列を読まない。

## この案の外
- **venue_grade_boat_stats のグレード**:
  - 今は `races.race_grade` をそのまま使い、NULL のレースを外している（2026-02-04 から集計）。
  - race_facts.race_grade は、節の補正 → races → race_series → class_code の順に NULL を埋めた値（mainGradeOf）なので、外れるレースと値が変わる。
  - facts へ替えるには、「races.race_grade と同じ値を使う」か「facts のグレードに替える（値が変わる、画面の確認が要る）」かの判断が要る。返還艇とは別の判断なので、この案では決めない。
- **トップスタート（top_start_stats、T-25）**: 値が変わるので保留のまま（台帳）。
