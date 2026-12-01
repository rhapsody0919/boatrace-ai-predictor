未審査の案。適用の根拠にしない

審査: system-architect（2026-12-01）が「条件つき可」。SQL はこのままマイグレーションにしてよい。workflow は下の「持ち主の手」の 3〜5（見張りの登録・ADR-0066 の追記）を同じ PR で済ませてから。指摘 P2・P3 は反映済み。

# GA4 の日別を Supabase に置く（growth_ga4_daily）

- 持ち主のセッション: local_742bc9d3-48aa-4426-8959-7c81d6a08824（GA4 の日次の取り込み。依頼と窓口は local_c39ec34d-e8b3-454c-8c1f-5dcbd07b116a、オーナー承認 2026-12-01）
- 目的: 窓口が「PV の状況は？」と 12/4・12/8 のコアアップデートの回復の確かめに、オーナーの手元のスクリプトなしで読み取りの SQL で答える
- 手本: Search Console の日次（`.github/workflows/growth-gsc-daily.yml`・`docs/db-migration/204_growth_gsc_daily.sql`・`scripts/growth/collect-gsc-daily.js`）
- 書き手: `scripts/growth/collect-ga4-daily.js`（service_role）。要求は `scripts/lib/growth/ga4Daily.js` の `ga4DailyQueries`（手元の ga4_daily.json と同じ型・正規表現・hostName の絞り）に、サイトの合計とチャネル別の4指標を足した物（`scripts/lib/growth/ga4DailyStore.js`）
- 読み手: claude_ro（窓口の会話）。画面では使わないので anon・authenticated には何も付けない
- 数字は repo・ログ・PR に出さない（この表にだけ置く）

## 表の形（縦持ち、1行 = 日 × 系列 × チャネル）

| series | channel | 入る列 | 中身 |
|---|---|---|---|
| `site` | `(all)` | page_views・sessions・active_users・new_users | サイトの合計（ユーザー数はチャネルの和にならないので別に取る） |
| `channel` | sessionDefaultChannelGroup | 同上 | チャネル別 |
| `pv_total` | チャネル | page_views | ga4_daily.json の pv_total と同じ（`channel` の page_views と同じ値になる見込み） |
| `pv_non_ja` | チャネル | page_views | /en・/ko・/zh-TW |
| `pv:トップ`・`pv:レース詳細`・`pv:日付のレース一覧`・`pv:選手`・`pv:会場`・`pv:記事` | チャネル | page_views | pagePath の型（ga4Daily.js の PAGE_TYPES） |
| `pv:その他` | チャネル | page_views | pv_total − pv_non_ja − 6つの型（スクリプトが引き算。0 と負の組は行を作らない。負の組の数だけログに出す） |
| `landing_total`・`landing:<型>` | `(all)` | sessions | google の自然検索（sessionSource=google・sessionMedium=organic）の着地 sessions |

取らなかった指標は NULL（0 と区別する）。行が無い組は 0 か、その他の引き算が負（GA4 の閾値の処理等）。1日は約100行（チャネル約10 × 系列）、1年で約4万行（目安・未検証）。

## SQL（窓口がマイグレーションにする。番号は PR を作るときの origin/master の最大＋1）

```sql
-- NNN: GA4 の日別（チャネル別の PV・sessions・ユーザー、ページの型ごとの PV、google の自然検索の着地）を置く表
--
-- 背景: GA4 のサイト全体の PV は非公開の hq の Mac が取っていて、hq を閉じてから取る物が無い。窓口が PV の状況と
--   コアアップデートからの回復を読み取りの SQL で答えられるように、龍神の Actions（growth-ga4-daily.yml、Environment prod-jobs）で
--   毎日取り、この表に置く。龍神は公開のリポジトリなので、数字は repo・ログ・artifact に出さず、この表にだけ置く。
-- 書き手: scripts/growth/collect-ga4-daily.js だけ（service_role）。毎回 GA4 の 7daysAgo〜yesterday（プロパティの時間帯）を取り直し、
--   変わらない行は書かない。site の行がある日だけ、今回の取得に無い組を主キーで消す。
-- 読み手: claude_ro。画面では使わないので anon・authenticated には何も付けない。
-- 戻し方: DROP TABLE public.growth_ga4_daily;（他の表から参照されない）

BEGIN;

SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.growth_ga4_daily (
    date              DATE        NOT NULL,
    series            TEXT        NOT NULL CHECK (series ~ '^(site|channel|pv_total|pv_non_ja|pv:.+|landing_total|landing:.+)$'),
    channel           TEXT        NOT NULL,
    page_views        INTEGER     CHECK (page_views >= 0),
    sessions          INTEGER     CHECK (sessions >= 0),
    active_users      INTEGER     CHECK (active_users >= 0),
    new_users         INTEGER     CHECK (new_users >= 0),
    fetched_at        TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (date, series, channel)
);

COMMENT ON TABLE public.growth_ga4_daily IS
    'GA4 の日別（hostName=www.boat-ai.jp）。series: site（合計、channel=(all)）・channel（sessionDefaultChannelGroup 別）・pv_total/pv_non_ja/pv:<型>（PV、チャネル別、型は scripts/lib/growth/ga4Daily.js の PAGE_TYPES、pv:その他は引き算）・landing_total/landing:<型>（google の自然検索の着地 sessions、channel=(all)）。取っていない指標は NULL。GA4 は Cookie に同意した人だけを数え、計測の切れ目は scripts/lib/ga4MeasurementBreaks.js。行が無い組は 0 か、pv:その他の引き算が負';
COMMENT ON COLUMN public.growth_ga4_daily.date IS 'GA4 のプロパティの時間帯の日（Search Console の PT の日と1日ずれうる）';
COMMENT ON COLUMN public.growth_ga4_daily.channel IS 'sessionDefaultChannelGroup。日付だけで取る系列（site・landing）は (all)';
COMMENT ON COLUMN public.growth_ga4_daily.fetched_at IS 'この行を最後に書いた取得の開始時刻（値が変わらない行は更新しない）';

-- 権限: 204（growth_gsc_daily）と同じ形。RLS は有効でポリシーなし。書くのは service_role（RLS を迂回）、読むのは claude_ro
ALTER TABLE public.growth_ga4_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.growth_ga4_daily FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.growth_ga4_daily TO service_role;
GRANT SELECT ON public.growth_ga4_daily TO claude_ro;

COMMIT;
```

索引は主キー（date が先頭）で足りる（日付で読む・消す）。

## 試験（適用の前）

- 手元の PGlite 等で上の SQL を流し、`claude_ro`・`service_role` の役を作ってから: anon で SELECT が拒まれる・service_role で upsert（同じ主キーで2回）が1行のまま・series の CHECK が `foo` を拒む・page_views に -1 を拒む
- スクリプトの純関数は `scripts/maintenance/verify-growth-ga4-daily.js`（CI）

## 適用と戻し

- 適用: 窓口がマイグレーションの PR を作り、オーナーが db-apply（`docs/operation/db-apply.md`）
- 確かめ（claude_ro）: `SELECT relrowsecurity FROM pg_class WHERE relname = 'growth_ga4_daily';`（true）・`SELECT has_table_privilege('anon', 'public.growth_ga4_daily', 'SELECT');`（false）
- 戻し: `DROP TABLE public.growth_ga4_daily;`

## 持ち主の手（鍵と workflow）

1. **Environment prod-jobs に secret `GA4_PROPERTY_ID` を足す**（今の `.github/workflows/` に GA4_PROPERTY_ID を使う物が無い。値は `.env.local` と同じ）
2. **`GOOGLE_SERVICE_ACCOUNT_KEY` のサービスアカウントが GA4 のプロパティの閲覧者か**を GA4 の管理 → プロパティのアクセス管理で確かめる（Search Console の閲覧者なのは確か。GA4 は未検証）
3. 下の workflow を `.github/workflows/growth-ga4-daily.yml` として足す（`.github/workflows/` は作り手が変えない）
4. 同じ PR で見張りに載せる（漏れると `verify-job-watch.js`・`verify-data-health-workflow-coverage.js` が CI で落ちる）
   - `scripts/watch/job-watch.json` の watched に `".github/workflows/growth-ga4-daily.yml",`（名前の順、growth-gsc-daily の次）
   - `.github/workflows/job-watch.yml` の `workflows:` に `- Growth GA4 Daily`
   - `scripts/lib/dataHealth/checks.js` の growth_gsc の次に `nightly("growth_ga4", "GA4 の日別（チャネル・ページの型・着地）", "growth-ga4-daily.yml", ["growth_ga4_daily"]),`
5. 同じ PR で ADR-0066 に追記する（下の「ADR-0066 の追記の案」。GSC の日次も同じ外れなのでまとめて書く）
6. 表の適用の後、Actions で過去分（backfill_from=2025-12-21・backfill_to=昨日）を dry_run=true で1回 → ログの日数と行数を見て dry_run=false

```yaml
name: Growth GA4 Daily

# GA4 の日別（チャネル・ページの型・google の自然検索の着地）を直近7日ぶん取り直し、Supabase の growth_ga4_daily へ upsert する
# （docs/design/ga4-daily/db-draft.md）。龍神は公開のリポジトリなので、数字をログ・artifact に出さない（日付と行数だけ）。
# 毎回7日を取り直すので、schedule が抜けた日は次の回で埋まる。失敗は job-watch.yml が拾う。
on:
  schedule:
    - cron: "33 1 * * *" # 予備（JST 10:33）
  # 主の起動: Key Canary の完了（30分ごと）。JST 10時台の最初の1回だけ取る（下の gate）。GSC の日次と同じ形
  workflow_run:
    workflows: [Key Canary]
    types: [completed]
  workflow_dispatch:
    inputs:
      backfill_from:
        description: "過去分の取り直しの開始日（YYYY-MM-DD）。空なら毎日の取り込みだけ"
        required: false
        default: ""
      backfill_to:
        description: "過去分の取り直しの終了日（YYYY-MM-DD）。backfill_from を入れたら必須"
        required: false
        default: ""
      dry_run:
        description: "取るだけで書かない（日付と行数だけ出す）"
        type: boolean
        default: true

concurrency:
  group: growth-ga4-daily
  cancel-in-progress: false

permissions:
  contents: read

env:
  FORCE_JAVASCRIPT_ACTIONS_TO_NODE24: true

jobs:
  gate:
    if: github.repository == 'rhapsody0919/boatrace-ai-predictor'
    runs-on: ubuntu-latest
    timeout-minutes: 2
    outputs:
      go: ${{ steps.t.outputs.go }}
    steps:
      - id: t
        env:
          EVENT: ${{ github.event_name }}
        run: |
          hm=$(TZ=Asia/Tokyo date +%H%M)
          if [ "$EVENT" != "workflow_run" ] || { [ "$hm" -ge 1000 ] && [ "$hm" -lt 1030 ]; }; then
            echo "go=true" >> "$GITHUB_OUTPUT"
          else
            echo "go=false" >> "$GITHUB_OUTPUT"; echo "JST $hm は取り込みの時刻でないので何もしない"
          fi

  collect:
    needs: gate
    if: needs.gate.outputs.go == 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 20
    environment: prod-jobs
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: 'npm'
      - run: npm ci

      - name: Write service account key
        env:
          GOOGLE_SERVICE_ACCOUNT_KEY: ${{ secrets.GOOGLE_SERVICE_ACCOUNT_KEY }}
        run: |
          if [ -z "$GOOGLE_SERVICE_ACCOUNT_KEY" ]; then
            echo "::error::GOOGLE_SERVICE_ACCOUNT_KEY が無い（Environment prod-jobs の secret 未設定）"
            exit 1
          fi
          mkdir -p credentials
          printf '%s' "$GOOGLE_SERVICE_ACCOUNT_KEY" > credentials/google-service-account.json

      # 入力は env 経由で渡し、式を run に直接埋めない
      - name: Collect
        env:
          GOOGLE_SERVICE_ACCOUNT_KEY_PATH: ./credentials/google-service-account.json
          GA4_PROPERTY_ID: ${{ secrets.GA4_PROPERTY_ID }}
          SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
          SUPABASE_SERVICE_KEY: ${{ secrets.SUPABASE_SERVICE_KEY }}
          FROM: ${{ github.event.inputs.backfill_from }}
          TO: ${{ github.event.inputs.backfill_to }}
          DRY_RUN: ${{ github.event.inputs.dry_run }}
        run: |
          # 過去分は from と to の両方が要る（片方だけなら毎日の窓に黙って倒さず止める）
          if { [ -n "$FROM" ] && [ -z "$TO" ]; } || { [ -z "$FROM" ] && [ -n "$TO" ]; }; then
            echo "::error::backfill_from と backfill_to は両方入れる"; exit 1
          fi
          args=()
          if [ -n "$FROM" ]; then args+=(--from "$FROM" --to "$TO"); fi
          if [ "$DRY_RUN" = "true" ]; then args+=(--dry-run); fi
          node scripts/growth/collect-ga4-daily.js "${args[@]}"

      - name: Clean up credentials
        if: always()
        run: rm -f credentials/google-service-account.json
```

## 窓口の読み取りの SQL

週別の1日あたりの PV（月曜始まり、サイトの合計）:

```sql
SELECT date_trunc('week', date)::date AS week, count(*) AS days, round(avg(page_views)) AS pv_per_day, round(avg(sessions)) AS sessions_per_day FROM growth_ga4_daily WHERE series = 'site' AND date >= '2026-10-26' GROUP BY 1 ORDER BY 1;
```

ページの型ごと・自然検索だけ等は `series LIKE 'pv:%'`・`channel = 'Organic Search'` で絞り、`sum(page_views) / count(DISTINCT date)` で1日あたりにする（1日に複数行あるので count(*) で割らない）。例:

```sql
SELECT date_trunc('week', date)::date AS week, series, round(sum(page_views)::numeric / count(DISTINCT date)) AS pv_per_day FROM growth_ga4_daily WHERE series LIKE 'pv:%' AND date >= '2026-10-26' GROUP BY 1, 2 ORDER BY 1, 2;
```

days が7未満の週は端で欠けている。最後の週には GA4 の処理中の昨日が入り、小さく出うる。計測の切れ目（`scripts/lib/ga4MeasurementBreaks.js`）をまたいで比べない。

## 決めたこと・限界

- 時間帯: 日付は GA4 の相対の日付（7daysAgo・yesterday）で渡し、プロパティの時間帯で数えさせる。時間帯をコードに書かない
- hostName=www.boat-ai.jp で絞る（ga4_daily.json と同じ）。非公開の週の数字（11/1〜9 等）がこの絞りで取った物かは未検証なので、最初の過去分の取り込みの後に窓口が手元の数字と1週だけ突き合わせる
- 型の正規表現（`ga4Daily.js` の PAGE_TYPES）を変えたら、7日より前の行には古い型の意味が残る。変えるときは過去分を全部取り直す
- 新しいデータの取得は Vercel Functions＋Cron（ADR-0066）が決まりだが、GSC の日次と同じく Actions に置く。理由は下の追記の案

## ADR-0066 の追記の案（workflow の PR に入れる）

> ## 追記（2026-12-01）: 自サイトの計測の取り込みは Actions＋prod-jobs に置く
>
> Search Console（growth-gsc-daily.yml）と GA4（growth-ga4-daily.yml）の日次の取り込みは、「新規の取得ジョブを Actions に足さない」の外に置く。
> - この ADR が Actions を退けた理由（分単位の取得の窓・Actions の遅れ・成功で0件の見逃し）が当たらない。日次の計測は数時間遅れても困らず、毎回直近7日を取り直すので抜けた日は次の回で埋まる。0件は exit 1、見張りは job-watch と data_health
> - Vercel に置くと Google のサービスアカウントの鍵を Vercel の env に置くことになり、人の枝の Preview にも載る。ADR-0097 が鍵を Environment prod-jobs に閉じた向きと逆になる
> - 条件: 窓の取り直し・0件で失敗・job-watch と data_health への登録。外部サイトの取得（スクレイピング）はこの例外に入らない

## data_health の夜の鮮度に growth_ga4_daily を足す（2026-12-01 追記）

未審査の案。適用の根拠にしない

審査: system-architect（2026-12-01）が「条件つき可」。条件（render の出力そのまま・戻しの文と順序・scenes-2 の試験3つ・適用は表に行が入った後）はこの節に反映済み。

背景: #3968 が `checks.js` に `nightly("growth_ga4", …)` を足したが、関数 `data_health_nightly_freshness` に `growth_ga4_daily` の項目が無く、master の verify が赤になった。窓口が #3971 で項目を外して除外に置いた。本来の形（表の側から「取れた日が進んでいるか」を見る）に戻すため、207（growth_gsc_daily）と同じ形で関数に1項目足す。

判定: GA4 の日次は JST 10 時台に GA4 の 7daysAgo〜yesterday（プロパティの時間帯）を取り直す。06:35 JST の評価（p_to = 前日）の時点で、前日の取り込みが取った「昨日」= p_to − 1 が平常の max(date)。`max(date) >= p_to - 2`（kind=date_lag、lagDays=2）で余裕は1日（目安・根拠なし。GSC の 207 と同じ幅）。見るのは `series = 'site'` の行だけ（サイトの合計。系列の一部だけが残った日を「取れた」としない）。取り込みが1日落ちても翌朝は通り、通知は2日続けて落ちた後（失敗そのものは job-watch がすぐ拾う）。

**未検証: GA4 のプロパティの時間帯。** 上は JST の前提。PT なら JST 10 時の yesterday は D−2 で平常が p_to−2、余裕が0になり1回の取りこぼしで誤報が出る。最初の取り込みの後に読み取りで `select max(date), max(fetched_at) from growth_ga4_daily where series = 'site';` を引き、max(date) が取得日（JST）の前日なら JST、そうでなければ lagDays=3 にしてから PR を作る。

### 1つの PR に入れる物（207 の #3388 と同じ組）

1. `scripts/lib/dataHealth/freshnessSql.js` の `NIGHTLY_FRESHNESS_ITEMS`、`growth_gsc_daily` の項目の次に:

```js
  // GA4 の日別（growth-ga4-daily.yml、JST 10 時台に GA4 の 7daysAgo〜yesterday を取り直す）。06:35 JST の評価（p_to = 前日）で
  // 平常の max(date) は p_to − 1（前日の取り込みが取った昨日）。lagDays=2 で余裕は1日（目安・根拠なし、GSC と同じ幅）
  {
    key: "growth_ga4_daily",
    table: "growth_ga4_daily",
    kind: "date_lag",
    lagDays: 2,
    observed: "(select max(date) from growth_ga4_daily where series = 'site')",
  },
```

2. `scripts/lib/dataHealth/functions.js` の `data_health_nightly_freshness` の `migration:` を `"NNN_data_health_growth_ga4_freshness.sql"` に
3. `scripts/lib/dataHealth/checks.js`・`workflowCoverage.js`: PR を作るときの origin/master に #3971 が入っていれば戻す（入っていなければ触らない。どちらだったかを PR 本文に書く。`nightly("growth_ga4", "GA4 の日別（チャネル・ページの型・着地）", "growth-ga4-daily.yml", ["growth_ga4_daily"])` を growth_gsc の次に戻し、除外から growth-ga4-daily.yml を外す）
4. `scripts/maintenance/verify-data-health-job.js`: `MIGRATION_FILES` の末尾に `"NNN_data_health_growth_ga4_freshness.sql"`、`FRESHNESS_STUB_SQL` に `CREATE TABLE growth_ga4_daily (date date, series text, channel text);`
5. `scripts/maintenance/verifyData/data-health-job-scenes-3.js`: 夜の全未達の件数を 12本・13件 → 13本・14件（`alerts.length === 13` → `14`、文に「12/1 に growth_ga4 を足して13本」）。項目が1つ増えた分の期待の追従で、通知が1件多いことを要る厳しくなる向き（207 の PR も同じ追従をした）。`NIGHTLY_FRESHNESS_CHECKS.length + 1` のように中身から導かず、数字の直書きのままにする
7. `scripts/maintenance/verifyData/data-health-job-scenes-2.js`: growth_gsc の境界の確かめ（`return { morning, morningNoRace };` の前）の次に、下の3つを足す（207 の PR が足した型。`series = 'site'` の絞りを消す変異を落とす）

```js
  check(
    "鮮度の関数（夜）: GA4 の日別は行が無ければ未達で observed=null",
    okOf(night, "growth_ga4_daily") === false && night.growth_ga4_daily.observed === null,
    show(night.growth_ga4_daily),
  );
  // 境界: p_to=09-18、lagDays=2 なので 09-16 は ok、09-15 は未達。site 以外の系列だけが新しくても未達
  const ga4At = async (rows) => {
    await db.exec(`BEGIN; INSERT INTO growth_ga4_daily (date, series, channel) VALUES ${rows};`);
    const n = await call("data_health_nightly_freshness", "2026-09-18");
    await db.exec("ROLLBACK;");
    return n.growth_ga4_daily;
  };
  const ga4Ok = await ga4At("('2026-09-16', 'site', '(all)')");
  const ga4Stale = await ga4At("('2026-09-15', 'site', '(all)')");
  const ga4OnlyChannel = await ga4At("('2026-09-15', 'site', '(all)'), ('2026-09-17', 'channel', 'Organic Search')");
  check(
    "鮮度の関数（夜）: GA4 の日別は site の行が評価の終端の2日前まで進んだら ok（09-16 は ok・09-15 は未達）、observed は実際の最終日",
    ga4Ok.ok === true && ga4Stale.ok === false && String(ga4Ok.observed).startsWith("2026-09-16"),
    show([ga4Ok, ga4Stale]),
  );
  check(
    "鮮度の関数（夜）: GA4 の日別は site 以外の系列だけが新しくても未達（series = 'site' の絞り）",
    ga4OnlyChannel.ok === false && String(ga4OnlyChannel.observed).startsWith("2026-09-15"),
    show(ga4OnlyChannel),
  );
```
6. マイグレーション `docs/db-migration/NNN_data_health_growth_ga4_freshness.sql`（下。`-- data_health_nightly_freshness` の行から後は 1 を当てた状態の `node scripts/maintenance/render-data-health-functions.js data_health_nightly_freshness` の出力。207 との差は growth_ga4_daily の1行だけ。手で書き写さず、PR を作るときに描き直して突き合わせる）

手元で確かめた: 1 だけを当てた状態の `verify-data-health-job.js` の赤は 3件。「207 の DDL が生成と一致」（2 と 6 で直る）・「夜の関数が全ての項目を返す」（4 のスタブの表と 6 で直る）・「12本が全て未達」（5 で直る）。今の master（1 なし）では 14件が赤。1〜7 を全部当てた状態（NNN=219 で仮置き、3 は今の master のまま＝#3971 の前）では `verify-data-health-job.js`・`verify-data-health-workflow-coverage.js`・`verify-data-health-report.js` が全て緑。7 の3つの試験は、関数と lib から `where series = 'site'` を消す変異で「site 以外の系列だけが新しくても未達」が落ちる（2026-12-01、手元。仮の変更は戻した）。

```sql
-- NNN: data_health の夜の鮮度に GA4 の日別（growth_ga4_daily）を足す
--
-- 背景: #3968 で growth-ga4-daily.yml を data_health の夜の項目（checks.js の nightly.growth_ga4）に載せたが、関数に
--   growth_ga4_daily が無く verify が赤になり、#3971 で除外に置いた。207（growth_gsc_daily）と同じ形で表の側から見る
--   （案 docs/design/ga4-daily/db-draft.md の「data_health の夜の鮮度」）。
--
-- 実装: scripts/lib/dataHealth/freshnessSql.js（NIGHTLY_FRESHNESS_ITEMS に growth_ga4_daily）・checks.js（nightly.growth_ga4）・
--   workflowCoverage.js（growth-ga4-daily.yml を除外から外す）。下の関数は
--   `node scripts/maintenance/render-data-health-functions.js data_health_nightly_freshness` の出力（手で書き写さない）。
--
-- 判定: GA4 の日次は JST 10 時台に 7daysAgo〜yesterday を取り直す。06:35 JST の評価（p_to = 前日）で
--   max(date) >= p_to - 2（kind=date_lag、lagDays=2）。平常の max(date) は p_to - 1 で余裕は1日（目安・根拠なし）。
--   series = 'site' の行だけを見る。observed は実際の max(date)。
--
-- 変更: CREATE OR REPLACE FUNCTION・REVOKE・GRANT・COMMENT のみ（読み取りの関数。表・データは変えない。ロックなし・冪等）。
--   207 の data_health_nightly_freshness を上書きする。218（growth_ga4_daily）が先に当たっていること。
--
-- 適用の前提: lib の差分が master に入っていること（db-apply は master の SQL を当てる）。コードが本番に出た後、適用まで
--   の 06:35 JST の実行では関数が項目を返さず「検査を実行できませんでした」が1回通知されうる。マージの後、次の定時の
--   デプロイ（05:45・11:45・17:45 JST）の前に当てれば出ない。SQL が先に当たっても、古いコードは増えた項目を読まないだけ。
--   表に行が入った後に当てる（行が無いと ok=false・observed=null が毎朝出る。猶予で隠さない）。承認の前に読み取りで
--   SELECT max(date) FROM growth_ga4_daily WHERE series = 'site';  が JST の今日−2 以上かを見る。無ければ取り込みの初回の後に承認する。
-- 適用後の確認（読み取りのみ。関数は service_role だけが実行できるので呼ばない）:
--   SELECT pg_get_functiondef('data_health_nightly_freshness(date)'::regprocedure) LIKE '%growth_ga4_daily%';  -- true
--   SELECT has_function_privilege('anon', 'data_health_nightly_freshness(date)', 'EXECUTE');  -- false
--   翌朝の data_health に growth_ga4 の未達も「検査を実行できませんでした」も無い
-- 戻し: 先に lib の差分（freshnessSql.js・functions.js・checks.js）を revert して本番に出し、その後に
--   docs/db-migration/207_data_health_growth_gsc_freshness.sql を全文そのまま当て直す（逆の順だと 06:35 に「実行できません」が出る。
--   render-data-health-functions.js --migration 207… は functions.js の migration を書き換えた後は使えない）。

-- data_health_nightly_freshness
CREATE OR REPLACE FUNCTION data_health_nightly_freshness(p_to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
SET statement_timeout = '60s'
AS $data_health$
BEGIN
  IF p_to IS NULL THEN
    RAISE EXCEPTION 'data_health_nightly_freshness: p_to が NULL です';
  END IF;
  RETURN (
    select q.o from (
with w as (
  select ((p_to::date + time '21:00') at time zone 'Asia/Tokyo') as since
), y as (
  select
    exists (
      select 1 from races r join race_results rr on rr.race_id = r.race_id
      where r.race_date = p_to::date and r.cancellation_status is distinct from 'confirmed' and rr.rank1 is not null
    ) as had_results,
    exists (
      select 1 from bet_recommendations b
      join races r on r.race_id = b.race_id
      join race_results rr on rr.race_id = b.race_id
      where r.race_date = p_to::date and b.model_id = 'moriarty' and b.recommendation <> 'skip' and rr.rank1 is not null
    ) as had_moriarty_bets,
    exists (
      select 1 from races r join race_conditions c on c.race_id = r.race_id
      where r.race_date = p_to::date and r.race_grade in ('SG', 'G1') and c.series_day >= 4
        and r.cancellation_status is distinct from 'confirmed'
    ) as had_point_rank
)
select jsonb_build_object(
  'outcome_distribution', jsonb_build_object('applicable', true, 'ok', coalesce((select max(created_at) from outcome_distribution) >= (select since from w), false), 'observed', (select max(created_at) from outcome_distribution)),
  'exhibition_time_top_stats', jsonb_build_object('applicable', true, 'ok', coalesce((select max(created_at) from exhibition_time_top_stats) >= (select since from w), false), 'observed', (select max(created_at) from exhibition_time_top_stats)),
  'losing_technique_stats', jsonb_build_object('applicable', true, 'ok', coalesce((select max(created_at) from losing_technique_stats) >= (select since from w), false), 'observed', (select max(created_at) from losing_technique_stats)),
  'nige_outcome_distribution', jsonb_build_object('applicable', true, 'ok', coalesce((select max(created_at) from nige_outcome_distribution) >= (select since from w), false), 'observed', (select max(created_at) from nige_outcome_distribution)),
  'winning_technique_stats', jsonb_build_object('applicable', true, 'ok', coalesce((select max(created_at) from winning_technique_stats) >= (select since from w), false), 'observed', (select max(created_at) from winning_technique_stats)),
  'top_start_stats', jsonb_build_object('applicable', true, 'ok', coalesce((select max(created_at) from top_start_stats) >= (select since from w), false), 'observed', (select max(created_at) from top_start_stats)),
  'venue_technique_period_stats', jsonb_build_object('applicable', true, 'ok', coalesce((select max(last_updated) from venue_technique_period_stats) >= p_to::date + 1, false), 'observed', (select max(last_updated) from venue_technique_period_stats)),
  'st_course_baseline', jsonb_build_object('applicable', y.had_results, 'ok', coalesce((select max(window_end) from st_course_baseline) >= p_to::date - 1, false), 'observed', (select max(window_end) from st_course_baseline)),
  'nige_second_by_course', jsonb_build_object('applicable', y.had_results, 'ok', coalesce((select max(window_end) from nige_second_by_course) >= p_to::date - 1, false), 'observed', (select max(window_end) from nige_second_by_course)),
  'growth_gsc_daily', jsonb_build_object('applicable', true, 'ok', coalesce((select max(date) from growth_gsc_daily) >= p_to::date - 3, false), 'observed', (select max(date) from growth_gsc_daily)),
  'growth_ga4_daily', jsonb_build_object('applicable', true, 'ok', coalesce((select max(date) from growth_ga4_daily where series = 'site') >= p_to::date - 2, false), 'observed', (select max(date) from growth_ga4_daily where series = 'site')),
  'accuracy_summary', jsonb_build_object('applicable', true, 'ok', coalesce((select max(updated_at) from accuracy_cache where key = 'accuracy_summary') >= (select since from w), false), 'observed', (select max(updated_at) from accuracy_cache where key = 'accuracy_summary')),
  'unified_model_accuracy', jsonb_build_object('applicable', true, 'ok', coalesce((select max(updated_at) from accuracy_cache where key = 'unified_model_accuracy') >= (select since from w), false), 'observed', (select max(updated_at) from accuracy_cache where key = 'unified_model_accuracy')),
  'unified_volatility_accuracy', jsonb_build_object('applicable', true, 'ok', coalesce((select max(updated_at) from accuracy_cache where key = 'unified_volatility_accuracy') >= (select since from w), false), 'observed', (select max(updated_at) from accuracy_cache where key = 'unified_volatility_accuracy')),
  'race_history_cache', jsonb_build_object('applicable', true, 'ok', coalesce((select max(updated_at) from race_history_cache) >= (select since from w), false), 'observed', (select max(updated_at) from race_history_cache)),
  'racer_grade_cache', jsonb_build_object('applicable', true, 'ok', coalesce((select max(updated_at) from racer_grade_cache) >= (select since from w), false), 'observed', (select max(updated_at) from racer_grade_cache)),
  'model_performance_daily', jsonb_build_object('applicable', y.had_moriarty_bets, 'ok', coalesce((select max(date) from model_performance_daily where model_id = 'moriarty') >= p_to::date, false), 'observed', (select max(date) from model_performance_daily where model_id = 'moriarty')),
  'racer_series_points', jsonb_build_object('applicable', y.had_point_rank, 'ok', coalesce((select max(scraped_at) from racer_series_points) >= (select since from w), false), 'observed', (select max(scraped_at) from racer_series_points)),
  'venues', jsonb_build_object('applicable', true, 'ok', coalesce((select max(updated_at) from venues) >= (select since from w), false), 'observed', (select max(updated_at) from venues)),
  'racer_aggregated_stats', jsonb_build_object('applicable', y.had_results, 'ok', coalesce((select max(calculated_at) from racer_aggregated_stats) >= (select since from w), false), 'observed', (select max(calculated_at) from racer_aggregated_stats)),
  'venue_grade_boat_stats', jsonb_build_object('applicable', y.had_results, 'ok', coalesce((select max(updated_at) from venue_grade_boat_stats) >= (select since from w), false), 'observed', (select max(updated_at) from venue_grade_boat_stats))
) || jsonb_build_object('_since', (select since from w)) as o
from y
) q
  );
END
$data_health$;

REVOKE ALL ON FUNCTION data_health_nightly_freshness(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION data_health_nightly_freshness(date) TO service_role;
COMMENT ON FUNCTION data_health_nightly_freshness(date) IS 'データ健全性の日次監視: 夜の集計（前日22時〜当日1時 JST）と、前日までに取り込む日次の表の鮮度（最終の更新時刻・日付が締めまでに進んだか）。p_to は前日。項目は scripts/lib/dataHealth/functions.js の NIGHTLY_FRESHNESS_ITEMS';
```

