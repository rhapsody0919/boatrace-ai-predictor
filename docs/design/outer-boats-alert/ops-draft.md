# 未審査の案。適用の根拠にしない

5号艇・6号艇アラートの朝のジョブの起動（[plan.md](plan.md) §1・§8 の H2・H3）。`.github/workflows/`・`scripts/watch/`・`vercel.json` は作り手が変えない（AGENTS.md の安全の4）ので、人の PR の差分の案としてここに置く。

## 順

```
5  マイグレーション（人、#4579 の db-draft から）→ db-apply（オーナー）
3  predict.py・manifest（alert-model）／4 成長モデル → Storage に上げる（オーナー）
6a export.js・generate-outer-alert.js・download.js（#4589）
H2 この §1・§2（人）→ master で手動の workflow_dispatch を1回（オーナー）。日付は今日、関門の記録と書いた行の数を見る
6c api/cron/outer-alert-dispatch.js・analogyDispatch.js の1行・registry.js・workflowCoverage.js（H2 の後。verify-analogy-dispatch.js が workflow のファイルを読む）
H3 §3（人）→ scrape_job_state の outer_alert_dispatch を live（オーナー。影の運転はしない、2026-12-09）
```

## 1. `.github/workflows/outer-alert-morning.yml`（新しいファイル）

```yaml
name: Outer Alert Morning

# 5号艇・6号艇アラートの朝の値（outer_alert_predictions ほか。docs/design/outer-boats-alert/plan.md §1）。
# schedule は使わない（GitHub Actions の定時実行は遅れ・欠落が常態）。起動は Vercel Cron からの workflow_dispatch
# （JST 07:40・08:10、api/cron/outer-alert-dispatch.js → scripts/lib/analogyDispatch.js の outer_alert_morning）。
# 2回とも全部を回す。書くのは締切の10分前より先のレースだけで ON CONFLICT DO NOTHING（1回目に書いた行は2回目で変わらない）。

on:
  workflow_dispatch:
    inputs:
      date:
        description: "JST の日付（YYYY-MM-DD）。空なら今日。締切を過ぎたレースは書かない"
        type: string
        required: false
        default: ""

concurrency:
  group: outer-alert-morning
  cancel-in-progress: false

permissions:
  contents: read

jobs:
  morning:
    environment: prod-jobs
    runs-on: ubuntu-latest
    timeout-minutes: 20
    env:
      SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
      SUPABASE_SERVICE_KEY: ${{ secrets.SUPABASE_SERVICE_KEY }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: "npm"
      - run: npm ci
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
          cache: "pip"
      - run: pip install -r scripts/ml/outer_alert/requirements.txt

      - name: Date
        id: d
        env:
          INPUT_DATE: ${{ inputs.date }}
        run: echo "date=${INPUT_DATE:-$(TZ=Asia/Tokyo date +%F)}" >> "$GITHUB_OUTPUT"

      - name: Download models (sha256 を manifest と照らす)
        run: node scripts/ml/outer_alert/download.js

      - name: Export
        run: node scripts/ml/outer_alert/export.js --date=${{ steps.d.outputs.date }} --dir=data/ml/outer_alert/run

      - name: Predict (関門 → 汎用モデル → 3連単 → 3着内 → 新人)
        run: python scripts/ml/outer_alert/predict.py --dir data/ml/outer_alert/run

      - name: Write predictions
        run: node scripts/daily/generate-outer-alert.js --date=${{ steps.d.outputs.date }} --dir=data/ml/outer_alert/run

      # 6b がマージされてから足す
      # - name: Rookie daily and yesterday's summary
      #   run: node scripts/daily/generate-rookie-daily.js --date=${{ steps.d.outputs.date }}

      # 朝の特徴量・入力・予測を残し、初日の翌日に組み直した値と照らす（plan §7・§9 の公開の条件）
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: outer-alert-${{ steps.d.outputs.date }}-${{ github.run_attempt }}-${{ github.run_id }}
          path: data/ml/outer_alert/run/
          retention-days: 30
          if-no-files-found: ignore

      - name: Notify Slack (失敗)
        if: failure()
        env:
          SLACK_WEBHOOK_URL: ${{ secrets.SLACK_WEBHOOK_URL }}
          RUN_URL: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}
        run: |
          payload=$(jq -n --arg url "$RUN_URL" \
            '{text: (":x: *5号艇・6号艇アラートの朝の生成が失敗しました*（07:40 の回なら 08:10 で取り直す。関門で止めた日もここに出る）\n" + $url)}')
          curl -s -X POST "$SLACK_WEBHOOK_URL" -H "Content-Type: application/json" -d "$payload"
```

- 予測の入出力の形は共有の契約（export.js の input.json・predict.py の predictions.json）に合わせる。predict.py の引数は alert-model の PR 3 の実物に合わせて直す
- plan §7 は「Storage に JSON で残す」だが、ここは Actions の artifact（30日）にした。鍵の要る書き込みを1つ減らすため。初日の照合に足りる（30日の後に要るなら Storage にする）
- モデルの Storage の置き場は `poirot/models/outer_alert/v1/`（plan §3）。上げるのはオーナー

## 2. 見張り（job-watch）

`.github/workflows/job-watch.yml` の `workflow_run.workflows:` に名前の順で1行:

```yaml
      - Outer Alert Morning
```

`scripts/watch/job-watch.json` の `watched` に名前の順で1行（rerunAllowed には入れない。2回目の起動が既にあるので、rerun は 08:10 と重なるだけ）:

```json
    ".github/workflows/outer-alert-morning.yml",
```

## 3. `vercel.json` の crons（H3、6c の後）

```json
    {
      "path": "/api/cron/outer-alert-dispatch",
      "schedule": "40 22 * * *"
    },
    {
      "path": "/api/cron/outer-alert-dispatch",
      "schedule": "10 23 * * *"
    },
```

- UTC 22:40・23:10 = JST 07:40・08:10（翌日の朝）。最初の締切は 11/25〜12/8 で最も早い日が 08:35、出走表は 05:01〜05:08 に入る（plan §1）
- mode は `scrape_job_state` の job='outer_alert_dispatch'。行が無い・off は起動しない。live で起動する

## 4. 6c で作り手が足す物（H2 の後、参考）

| ファイル | 中身 |
|---|---|
| `api/cron/outer-alert-dispatch.js` | in-caution-dispatch.js と同じ型。`createAnalogyDispatchRun("outer_alert_morning")`、job は `outer_alert_dispatch`、modeGated |
| `scripts/lib/analogyDispatch.js` | `DISPATCH_WORKFLOWS` に `outer_alert_morning: { workflow: "outer-alert-morning.yml", inputs: {} }` |
| `scripts/lib/scrapeJobs/registry.js` | `outer_alert_dispatch`（monitor・leaseSec 60・maxDurationSec 60・failureAlertAfter 1） |
| `scripts/lib/dataHealth/workflowCoverage.js` | `outer-alert-morning.yml` を watched_elsewhere（data_health の締切の後の行の割合、plan §6） |
| verify | 配線（レジストリ・api/cron・vercel.json の UTC 22:40・23:10・workflow の concurrency）。vercel.json は H3 の後に足すので、6c では cron の行の検査を「あれば時刻を照らす」にする |
