# 未審査の案。適用の根拠にしない

5号艇・6号艇アラートの朝のジョブの起動（[plan.md](plan.md) §1・§8 の H2・H3）。`.github/workflows/`・`scripts/watch/`・`vercel.json` は作り手が変えない（AGENTS.md の安全の4）ので、人の PR の差分の案としてここに置く。

## 順

```
5  マイグレーション（人、#4579 の db-draft から）→ db-apply（オーナー）
3  predict.py・manifest・requirements（alert-model）／4 成長モデル → Storage に上げる（オーナー）
6a export.js・generate-outer-alert.js・download.js（#4589）
6b generate-rookie-daily.js の前日の要約（#4592。H2 の前に入れ、H2 の workflow に初めから載せる）
H2 §1・§2（人。4ファイル）→ master で手動の workflow_dispatch を1回（オーナー。08:25 より前に。関門の記録・各段の所要・書いた行の数を見る）
6c api/cron/outer-alert-dispatch.js・analogyDispatch.js の1行・registry.js（H2 の後。verify-analogy-dispatch.js が DISPATCH_WORKFLOWS の全行の yml を読む）
H3 §3（人）→ 翌日の定時の配備（ADR-0106）の後に scrape_job_state の outer_alert_dispatch を live（オーナー。影の運転はしない、2026-12-09）
8  見張り（plan §6）: checks.js に outer-alert-morning.yml の行の割合を足し、同じ PR で workflowCoverage.js の除外を外す（両方に載ると verify が赤）
```

## 1. `.github/workflows/outer-alert-morning.yml`（新しいファイル）

```yaml
name: Outer Alert Morning

# 5号艇・6号艇アラートの朝の値（outer_alert_predictions ほか。docs/design/outer-boats-alert/plan.md §1）。
# schedule は使わない（GitHub Actions の定時実行は遅れ・欠落が常態）。起動は Vercel Cron からの workflow_dispatch
# （JST 07:40・08:10、api/cron/outer-alert-dispatch.js → scripts/lib/analogyDispatch.js の outer_alert_morning）。
# 2回とも全部を回す。書くのは締切の10分前より先のレースだけで ON CONFLICT DO NOTHING（1回目に書いた行は2回目で変わらない）。

# 日付の入力は持たない（今日に固定）。未来の日付で起動すると、前日の結果が入る前の履歴で作った値が ON CONFLICT DO NOTHING で直らなくなる
on:
  workflow_dispatch:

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
        run: echo "date=$(TZ=Asia/Tokyo date +%F)" >> "$GITHUB_OUTPUT"

      - name: Download models (sha256 を manifest と照らす)
        run: node scripts/ml/outer_alert/download.js

      - name: Export
        env:
          DATE: ${{ steps.d.outputs.date }}
        run: node scripts/ml/outer_alert/export.js --date="$DATE" --dir=data/ml/outer_alert/run

      - name: Predict (関門 → 汎用モデル → 3連単 → 3着内 → 新人)
        run: python scripts/ml/outer_alert/predict.py --dir data/ml/outer_alert/run

      - name: Write predictions
        env:
          DATE: ${{ steps.d.outputs.date }}
        run: node scripts/daily/generate-outer-alert.js --date="$DATE" --dir=data/ml/outer_alert/run

      - name: Yesterday's summary
        env:
          DATE: ${{ steps.d.outputs.date }}
        run: node scripts/daily/generate-rookie-daily.js --date="$DATE"

      # 08:10 の回（JST 08:00 以降）だけ、関門で外したレースが残っていれば赤にして Slack・job-watch に出す（07:40 の回は 08:10 で取り直すので鳴らさない）
      - name: Gate check (08:10 の回だけ)
        run: |
          skipped=$(jq '.skipped | length' data/ml/outer_alert/run/predictions.json)
          hour=$(TZ=Asia/Tokyo date +%H)
          echo "関門で外したレース: ${skipped}（JST ${hour}時）"
          if [ "$hour" -ge 8 ] && [ "$skipped" -gt 0 ]; then
            jq -c '.skipped' data/ml/outer_alert/run/predictions.json
            exit 1
          fi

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
            '{text: (":x: *5号艇・6号艇アラートの朝の生成が失敗しました*（07:40 の回なら 08:10 で取り直す。08:10 の回は関門で外したレースが残ったときもここに出る）\n" + $url)}')
          curl -s -X POST "$SLACK_WEBHOOK_URL" -H "Content-Type: application/json" -d "$payload"
```

- 予測の入出力の形は共有の契約（export.js の input.json・predict.py の predictions.json の `skipped`）に合わせる。predict.py の CLI は `--dir`（alert-model と合意、2026-12-09）
- 朝の値は Actions の artifact（30日）に残す（plan §7 も同じに直した）。鍵の要る書き込みを1つ減らす。repo は公開で、artifact はログインした誰でも落とせるので、`data/ml/outer_alert/run/` には anon で読める表と同じ値だけを置き、モデル（scripts/ml/models/outer_alert/）・非公開の数は置かない
- 07:40 と 08:10 は同じ concurrency の group で、07:40 の回は timeout 20分で 08:00 までに終わる。GitHub の待ちの枠は1つなので、朝の 07:40〜08:30 は手で起動しない（待っている 08:10 の回が取り消される）
- 08:10 の回が書けるのは最も早い締切 08:35 の10分前の 08:25 まで。所要は未検証なので、H2 の手の起動で各段の所要を取り、ここに書く。足りなければ2回目を 08:00 に早める
- モデルの Storage の置き場は `poirot/models/outer_alert/v1/`（plan §3）。上げるのはオーナー

## 2. 見張り（H2 の残りの3ファイル）

`scripts/lib/dataHealth/workflowCoverage.js` の `WORKFLOW_EXCLUSIONS` に1行（verify-data-health-workflow-coverage.js は prod-jobs の workflow が checks.js か除外に載ることを求める。workflow と同じ PR に入れないと、先でも後でも赤になる）:

```js
  "outer-alert-morning.yml": {
    kind: "watched_elsewhere",
    reason:
      "job-watch の失敗と Slack。data_health の締切の後の行の割合（plan §6）は PR 8 で checks.js に載せ、そのときこの除外を外す",
  },
```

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
- cron が効くのはマージの後の定時の配備（ADR-0106）から。live にするのはその後
- 6c が足す vercel.json の検査（下の §4）は、この PR で「2本あり UTC 22:40・23:10」に締める（条件を厳しくする向き）
- cron は 90 本から 92 本になる。Vercel のプロジェクトあたりの上限は、H3 の前に公式で確かめる（未検証）

## 4. 6c で作り手が足す物（H2 の後、参考）

| ファイル | 中身 |
|---|---|
| `api/cron/outer-alert-dispatch.js` | in-caution-dispatch.js と同じ型。`createAnalogyDispatchRun("outer_alert_morning")`、job は `outer_alert_dispatch`、modeGated |
| `scripts/lib/analogyDispatch.js` | `DISPATCH_WORKFLOWS` に `outer_alert_morning: { workflow: "outer-alert-morning.yml", inputs: {} }` |
| `scripts/lib/scrapeJobs/registry.js` | `outer_alert_dispatch`（monitor・leaseSec 60・maxDurationSec 60・failureAlertAfter 1） |
| verify | 配線（レジストリ・api/cron・workflow の concurrency）。vercel.json は H3 で足すので、6c では cron の行を「あれば UTC 22:40・23:10」で照らし、H3 で「2本あり」に締める |

## 5. 本番での確かめ（読み取りは窓口か Claude の claude_ro、書き込みはオーナー）

- H2 の手の起動の前: 表4つと RPC があり権限が正しい（db-draft の事後の確認の1文）。Storage の `poirot/models/outer_alert/v1/` に manifest の全部（C1 で8本、#4618）がある
- H2 の手の起動: master で 08:25 より前に。このとき書いた行も締切の前の固定の値になる（公開の前なら表を消してよい、plan §10）
- H2 の後: 今日の outer_alert_predictions の count(*) が、races の今日の「起動の時刻＋10分より後の締切」の件数から関門で外した数を引いた物と同じ。新人の艇に帯が無い
- H3 の後: オーナーが scrape_job_state の `job='outer_alert_dispatch'` を SELECT で読んでから live にする（行が無ければ INSERT）。翌朝 07:40・08:10 の後に `last_report.dispatched=true`・Actions の run が2本・行の数を読む

## 審査の反映（system-architect 2026-12-09）

| 指摘 | 対応 |
|---|---|
| P1 workflowCoverage.js の除外が 6c だと H2 の verify が赤 | H2 に移した（4ファイル） |
| P2 任意の日付の入力で未来の値が固定されうる・式の差し込み | 入力を消して今日に固定、run には env で渡す |
| P2 関門で外したレースがどこにも出ない | 08:10 の回だけ、残っていれば赤にする段 |
| P2 新人の要約の段が後回し | 6b を H2 の前に入れ、初めから載せる |
| P2 6c の vercel.json の検査が弱いまま | H3 で締める |
| P2 08:10 の回の所要 | H2 の手の起動で測る。足りなければ 08:00 |
| P3 artifact の置き場・手の起動の時間帯・cron の数 | 注に書いた。plan §7 を artifact に直した |
