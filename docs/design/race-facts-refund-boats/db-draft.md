# race_facts に返還艇（refund_boats）と公式の格（official_grade）を足す（DB の変更の案）

> **未審査の案。適用の根拠にしない。** マイグレーションは作り手が作らない（AGENTS.md 安全の3）。人がマイグレーションの PR に写し、オーナーが db-apply で当てる。system-architect の審査（2026-12-03）は2回とも「直して進める」。返還艇の回の指摘（P1 1・P2 4・P3 3）と、公式の格を足した回の指摘（P1 2・P2 3・P3 2）を、この版で直した。

## 目的
レーン F の A（前集計の書き手の読みを facts に替える、docs/design/past-data-backfill/plan.md §7、ADR-0113）は、2026-12-03 の時点で3族が残る。3族とも、返還艇の枠番（`race_results.refund_boats`）を読んで、着の位置にいる返還艇を「その着の艇なし」として飛ばす（`placedRanks`、BOA-579）。race_facts にはこの列が無いので、値を変えずに facts へ替えられない。

| 前集計の表 | 部品 | 書き手 | 窓 | 返還艇の使い方 |
|---|---|---|---|---|
| outcome_distribution | R-55・V-49・T-01 | scripts/daily/update-outcome-distribution.js | 90日 | `aggregateOutcomeDistribution` が 1〜3着の返還艇を飛ばす |
| nige_outcome_distribution | T-04 | scripts/daily/update-nige-outcome-distribution.js | 90日 | 同上 |
| venue_grade_boat_stats | T-09 | scripts/daily/calculate-venue-grade-stats.js | 2026-02-04〜 | `placedRanks`（グレードの差は下の「この案の外」） |

3族とも窓は本体の期間（2025-12-03〜）の中で、kb の期間は読まない。

## 公式の格（official_grade）を同じ回で足す理由（オーナーの決定 2026-12-03）
- オーナーの決定（12/3 09:00、窓口で直接）: 会場別のグレードの集計（venue_grade_boat_stats）は、公式のグレードどおりに分ける。レディース CC のレースは G2、QC シリーズのレースは G3 にする。
- races.race_grade は、公式の出走表の節の見出しの格（`.heading2_title` のクラス、raceListParser.js の parseGrade）の写し。同じ日の全レースが同じ格になる。CC とレディース CC の日は全部 SG、QC と QC シリーズの日は全部 G1。
  - 公式のレースのページには、レースごとの大会の印が無い。2つの大会が分かれるのは、得点率一覧（pointrank）の2つの表（選手の名簿）だけ（official-data-spec、2026-12-03 に公式で照合）。
- race_facts.race_grade（mainGradeOf）は「特別な節の補正 → races → race_series → class_code」の順で決まる。補正には2種がある（racerCareerSeries.js の SPECIAL_SERIES_RULES）。
  - split（qc・cc）: 選手のつながりで組を分ける。公式の名簿と合う（2025 福岡・2026 常滑・2025 大村で、両表の選手が重ならない）。
  - whole（バトルトーナメント）: 節の全部を G1 にする。勝率の点の数え方で、公式の格は一般。
- race_grade は 190 の勝率の点の数え方と同じ規則で作っている（勝率の点の計算 `compute_racer_career_counts` 自体は facts を読まない）ので変えない。代わりに、split だけを当てた格を別の列にする。
- 返還艇と同じ回に足す理由: venue_grade_boat_stats を facts へ切り替えるには、どちらの列も要る。DB の変更と約3夜の書き直しが1回で済む。

## 方針
- **列を1つ足す**: `race_facts.refund_boats smallint[]`。NULL を許し、既定値なし。
  - 本体（era='main'）は `race_results.refund_boats` をそのまま写す。意味は 078 と同じ: 昇順の枠番、返還が無ければ `'{}'`、NULL は未判定。
  - kb（era='kb'）は NULL。kb_archive_* に返還艇の列は無く、kb の race_status も NULL（raceFactsKb.js）。3族は kb を読まないので困らない。
- **列をもう1つ足す**: `race_facts.official_grade text`。NULL を許し、既定値なし。
  - 本体: split の補正（qc・cc）があればその格、無ければ races.race_grade。whole の補正（バトルトーナメント）は使わない。race_series・class_code で埋めることもしない（races.race_grade が NULL なら NULL。今の集計は NULL を外している）。
  - kb: split の補正があればその格、無ければその日の格（kb_archive の開催日の race_grade）。版を上げると kb の約37万行は次の CLI でどのみち書き直されるので、今埋める。後から埋めると、また版を上げて書き直すことになる。今の3族は kb を読まない。
  - 列の位置は `race_grade` の直後。main と kb の組み立てで揃える（verify-race-facts-main-rows.js は列の順まで見る）。
- **split の判定の範囲を広げる（書き手の PR、DB の変更なし）**:
  - 今の main の巡回は、特別な節の補正を、書く窓の範囲だけで判定する（raceFactsMainJob.js の `loadOverrides` → `loadJudgeInputs({ ranges: [range] })`）。
  - 直近の窓は2日だけなので、選手のつながりが割れる。CC の基準の「最終日の12R」も窓の最後の日になる。その結果、CC の SG 側のレースが G2 に落ちうる。CC は seedMissing にならないので、黙って誤る。夜の半月の巡回でも、最後の半月が最終日の前で切れると同じ誤りを書く。今の race_grade も同じ原因で誤りうる（本番は未確認。下の事前の確かめで見える）。
  - 直し方: 判定にだけ使う範囲を `{ from: 窓の始め − 8日, to: min(窓の終わり + 8日, 翌日) }` に広げる。8日は、節の最長6日に `SERIES_GAP_DAYS`（2）を足した日数。補正の Map は race_id で引くので、窓の外の補正が混ざっても害は無い。
  - 節の途中の CC（最終日の12R がまだ無い）は、広げても直らない。終わった後の夜の巡回で確定する暫定の値になる。venue_grade_boat_stats は毎日全期間を集計し直すので、誤りは facts が直った翌日に消える。基準を別の印（race_conditions の is_final_day 等）に替えるのは、official-data-spec の確認が要る別の判断。
  - 開催中の QC は、トライアルのレース（基準）が入るまで split が当たらず、races の値（G1）のまま。基準が入った後の巡回で直る（seedMissing、main では止めずに進む）。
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
ALTER TABLE public.race_facts ADD COLUMN IF NOT EXISTS official_grade text;
COMMENT ON COLUMN public.race_facts.refund_boats IS
  '返還艇の枠番（昇順、返還なしは空配列、NULL は未判定または kb）。本体は race_results.refund_boats の写し（078）';
COMMENT ON COLUMN public.race_facts.official_grade IS
  '公式の大会の格。races.race_grade（kb はその日の格）に、同じ日に2つの大会がある節（QC・CC）の組分けだけを当てた値。勝率の点の補正（バトルトーナメント）は当てない';
COMMENT ON COLUMN public.race_facts.race_grade IS
  '勝率の点の数え方の格（190 と同じ。特別な節の補正（split と whole）→ races → race_series → class_code）。公式の大会の格は official_grade';
```

refund_boats に CHECK 制約は付けない。race_results 側にも無く、写しなので元と同じ値の幅にとどめる。official_grade にも付けない。212 の race_grade にも CHECK が無く、値は races.race_grade と補正の語（SG・G1・G2・G3・ippan）の写しに限られる。

当てる時刻: race_facts_main の起動（`*/30`）の合間で、kb の CLI が止まっている間（215 と同じ）。

## 書き手の変更（適用の後、3段の PR。#3935 → #3936 と同じ型）
1. **マイグレーションの PR**（人）: M1 の SQL と、`scripts/maintenance/verifyData/race-facts-migration-files.js` にその SQL の export を足す。窓口の分け方（2026-12-03）: 返還艇は 222（#4174）、公式の格（official_grade と2つの COMMENT）は 223 の別の PR にし、同じ回の db-apply で 222 → 223 の順に当てる。書き手の版の上げは2本の後に1回
2. **verify の準備の PR**: PGlite で `RACE_FACT_COLUMNS` を INSERT する verify 5本に、新しい SQL を流す行を足す。
   - 5本: verify-race-facts-main-rows・kb-rows・wind-sector-rows・field-gender・course-baseline-facts
   - 列を足す前に流しておかないと、書き手の PR で PGlite が列を知らずに落ちる
   - 既存の verify を変えるので、H5 の分類器に当たるかは未確定（data-gaps/db-draft.md と同じ）
3. **書き手の PR**: 下の変更と、版の値を直に書いた期待値2本（verify-race-facts-kb-rows.js・verify-race-facts-wind-sector-rows.js の `RACE_FACTS_RULE_VERSION` 4）。
   - 列の並び: verify-race-facts-main-rows.js は `Object.keys(row)` が `RACE_FACT_COLUMNS` と順まで一致することを見る。main と kb の組み立てで、同じ位置（`race_status` の後）に足す。

書き手の変更の中身:
- `scripts/lib/raceFactsMain.js` の `resultColumns` に `refund_boats: orNull(r.refund_boats)` を足す。race_results は `*` で読んでいる（raceFactsMainJob.js 116行）ので、読みは変えなくてよい。
- 公式の格:
  - `gradeOverridesOf`（racerCareerSeries.js）が返す組に、split の格だけを並べた配列（whole は null）を足す。
  - `overrideMapsOf`（raceFactsKbJob.js）で Map にする。`seriesKinds` と同じく、数が違えば throw する。
  - 並びを持たない呼び手から来たら「公式の補正なし」にする。`grades` で代わりに埋めない（埋めると whole の G1 が漏れる）。
  - `buildMainRaceFact` は `official_grade: officialOverride ?? race.race_grade ?? null`、`buildKbRaceFact` は `officialOverride ?? day.race_grade ?? null`。
  - `computeCounts` は `raceIds`・`grades` だけを RPC に渡すので、並びが増えても害は無い。
  - main の巡回の判定の範囲を広げる（上の「split の判定の範囲を広げる」）。
- `scripts/lib/raceFactsKb.js`: `RACE_FACT_COLUMNS` に `refund_boats`（`race_status` の後）・`official_grade`（`race_grade` の後）。kb の refund_boats は null。`RACE_FACTS_RULE_VERSION` を 4 → 5 に上げる。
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
    SELECT attname, format_type(atttypid, atttypmod), attnotnull FROM pg_attribute
    WHERE attrelid = 'public.race_facts'::regclass AND attname IN ('refund_boats', 'official_grade') AND NOT attisdropped;
    -- 期待: refund_boats が smallint[]・false、official_grade が text・false
    ```

  - 写しと版: 期待は `old_version`・`differ` が0、`null_copied` が事前に数えた race_results の NULL の件数と同じ。

    ```sql
    SELECT count(*) FILTER (WHERE f.rule_version < 5) AS old_version,
           count(*) FILTER (WHERE f.refund_boats IS DISTINCT FROM r.refund_boats) AS differ,
           count(*) FILTER (WHERE f.refund_boats IS NULL) AS null_copied
    FROM race_facts f JOIN race_results r USING (race_id)
    WHERE f.era = 'main';
    ```

  - 公式の格の差: 期待は、差が出るのが常滑の 2026-11-24〜29 の行だけ。その G2 の件数が、公式の得点率一覧のレディース側の名簿から数えた件数と合う。

    ```sql
    SELECT r.venue_code, r.race_date, r.race_grade, f.official_grade, count(*)
    FROM race_facts f JOIN races r USING (race_id)
    WHERE f.era = 'main' AND f.official_grade IS DISTINCT FROM r.race_grade
    GROUP BY 1, 2, 3, 4 ORDER BY 1, 2;
    ```

## 値の変わる見積り（venue_grade_boat_stats、窓 2026-02-04〜）
- 窓の中の特別な節は、常滑の CC（2026-11-24〜29）だけ（公式の gradesch で照合）。
- 常滑のレディース CC のレースが SG から G2 へ移る。約27レースの見込み（目安、根拠は72レース × 出場者の比 21/55 だけ）。常滑の SG の行は約72から約45レースになり、G2 の行が新しくできる。ほかの会場は変わらない。
- 住之江の QC（2026-12-26〜31）は、切り替えが間に合わなければ QC シリーズのレースが G1 に入る。
- 本番の件数の確かめ（読み取り、適用の前に流せる）。期待は、常滑の CC の日（2026-11-24〜29）と、津（09）の 2026-10 のバトルトーナメントの行だけ。ほかに出たら、races の NULL を facts が埋めた行か、補正の誤り。
  - 常滑の日の `facts_grade` の SG・G2 の件数を、公式の得点率一覧の名簿と照らす。今の race_grade に、上の「判定の範囲」の誤りが出ているかもこれで分かる。

```sql
SELECT r.venue_code, r.race_date, r.race_grade AS races_grade, f.race_grade AS facts_grade, count(*)
FROM races r JOIN race_facts f USING (race_id)
WHERE r.race_date >= '2026-02-04' AND r.race_grade IS DISTINCT FROM f.race_grade
GROUP BY 1, 2, 3, 4 ORDER BY 1, 2;
-- facts の race_grade は whole の補正も含むので、津（09）の 2026-10 のバトルトーナメント（ippan→G1）も出る。それは official_grade では変わらない。
-- races.race_grade が NULL の行を facts が race_series・class_code で埋めた行も出る（2026-02-04 以降は0の見込み、未検証）
```

## 試験（審査の後、PR に付ける verify の案）
- PGlite: 212・213・215 を流した後に M1 を2回流しても落ちない。列が smallint[] で NULL を許す。
- 組み立て: `buildMainRaceFact` の refund_boats が race_results と同じになる（`'{}'`・`{3}`・`{2,5}`・NULL の4場面）。kb は NULL。
- 公式の格: QC の組（トライアル側 G1・シリーズ側 G3）、CC の組（SG・G2）、バトルトーナメント（races の ippan のまま、race_grade は G1）、補正の無いレース（races の値）、races が NULL（NULL）、並びを持たない呼び手（補正なし）。
- 判定の範囲: 2日の窓と、最終日の翌日の窓の両方で、CC の組が節全体で判定したときと一致する。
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
- **戻し**: 書き手の PR を戻し、Vercel の本番のデプロイの sha が revert を含むのを確かめてから、`SET LOCAL lock_timeout = '10s'; ALTER TABLE public.race_facts DROP COLUMN IF EXISTS refund_boats, DROP COLUMN IF EXISTS official_grade;`。race_grade の COMMENT は残してよい。
  - 新しい書き手が動いたまま DROP すると、`fetchExistingRows` の select が 42703 で落ちる。`failOnFetchError` で書かずに止まるので黙っては壊れないが、cron が止まる。
  - 戻すと版が 5 → 4 に戻り、main の全行がもう一度書き直される。
  - 3族の切り替えの後に戻すなら、3族を先に戻す。
  - `get_racer_runs` の出力から列が消えるが、画面はこの列を読まない。

## この案の外
- **races.race_grade を読むほかの所**: 出走表の格の札、会場・節・選手の格別の集計（src/services/racerQueries7・meetQueries3・venueQueries3、scripts/daily/update-racer-course-technique-stats・calculate-accuracy）。オーナーの決定は会場別のグレードの集計の範囲で、ほかに広げるかは別の判断。
- **トップスタート（top_start_stats、T-25）**: 値が変わるので保留のまま（台帳）。
