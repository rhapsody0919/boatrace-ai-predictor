未審査の案。適用の根拠にしない

審査: system-architect（2026-12-01）が「条件つき可」。SQL はこのままマイグレーションにしてよい。workflow は下の「持ち主の手」の 3〜5（見張りの登録・ADR-0066 の追記）を同じ PR で済ませてから。指摘 P2・P3 は反映済み。

# GA4 の日別を Supabase に置く（growth_ga4_daily）

- 持ち主のセッション: local_742bc9d3-48aa-4426-8959-7c81d6a08824（GA4 の日次の取り込み。依頼は local_c39ec34d-e8b3-454c-8c1f-5dcbd07b116a、窓口は local_efd43407-b2a5-499c-985b-8dd1fdc649db、オーナー承認 2026-12-01）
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
