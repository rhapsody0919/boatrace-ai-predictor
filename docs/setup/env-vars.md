# 環境変数一覧

| 変数 | 用途 |
|------|------|
| `SUPABASE_URL` | Supabase接続 |
| `SUPABASE_SERVICE_KEY` | Supabase管理者操作（`SUPABASE_SERVICE_ROLE_KEY`ではない。2026-09-12訂正、`scripts/lib/supabaseClient.js`が正） |
| `SUPABASE_RO_DB_URL` | 本番を読み取り専用ロール `claude_ro` で読む（`scripts/db/ro-query.js`、ADR-0096）。Session pooler・ユーザー名 `claude_ro.<project-ref>`。`.env.local` だけに置き、CI・Vercel には置かない。作り方は `docs/db-migration/166-runbook.md` |
| `VITE_SUPABASE_URL` | フロントエンド用Supabase |
| `VITE_SUPABASE_ANON_KEY` | フロントエンド用Supabaseキー |
| `VITE_GA_MEASUREMENT_ID` | Google Analytics |
| `LINEAR_API_KEY` | Linear連携 |
| `LINEAR_TEAM_ID` | LinearチームID |
| `GOOGLE_SERVICE_ACCOUNT_KEY_PATH` | Google のサービスアカウントの鍵ファイルのパス（GA4・Search Console のレポート。既定は `credentials/google-service-account.json`。`scripts/lib/googleServiceAuth.js`） |
| `GITHUB_MERGE_TOKEN` | **廃止（2026-10-20、ADR-0097）**。以前はブログ記事 Draft PR の自動マージ（sns-hub admin、Fine-grained PAT、ADR 0034）。失効と削除はオーナー（ADR-0034 の追記） |
| `YOUTUBE_CLIENT_ID` | YouTube Data API v3連携（ADR 0035） |
| `YOUTUBE_CLIENT_SECRET` | YouTube Data API v3連携（ADR 0035） |
| `YOUTUBE_REFRESH_TOKEN` | YouTube Data API v3連携、ユーザー自身のOAuth同意で取得（ADR 0035）。自動送信の公開の切り替え（`videos.update`）に `youtube` の scope が要る（sns-pdca-loop tasks 26） |
| `X_OAUTH_CLIENT_ID` | X の OAuth 2.0（PKCE）の Client ID。Production のみ（sns-pdca-loop、ADR 0093） |
| `X_OAUTH_CLIENT_SECRET` | X の OAuth 2.0 の Client Secret（confidential client）。Production のみ・Sensitive（ADR 0093） |
| `SNS_TOKEN_ENC_KEY` | X のトークンを DB（`sns_oauth_tokens`）に AES-256-GCM で暗号化する鍵（32バイトの base64）。Production のみ・Sensitive（ADR 0093） |
| `INTERNAL_API_KEY` | 自分の処理が `/api` を呼ぶときの合言葉（ヘッダ `x-ryujin-internal-key`、BOA-1110・ADR-0103）。値は1つで、Vercel の Production・Preview と GitHub の environment `prod-jobs` の secret に同じ値を置く（2026-11-03 オーナー決定）。Mac の龍神のスクリプト（全貌動画の `daily.mjs`・`fetch-materials.mjs`、`scripts/analysis/*`）は `.env.local` から読む。hq は hq の置き場。付ける側は `api/_lib/internalApiHeaders.js`、付け忘れは `verify-internal-api-callers.js`（CI）が止める。無いときは合言葉を付けないだけ（関門が enforce になると 403） |
| `INTERNAL_API_KEY_NEXT` | 合言葉の回し替えのときだけ置く次の値（関門は `INTERNAL_API_KEY` と両方を受け付ける。手順は `docs/design/public-api-lockdown/plan.md` §2.2）。ふだんは置かない |
| `API_GATE_MODE` | `/api` の関門の段階。`observe`（既定。拒む候補をログに出すだけ）／`enforce`（403）。Vercel の環境変数で、変えたら Redeploy が要る（ADR-0103、plan §2.2・§4 の段階3・4）。段階3（middleware の matcher に `/api/:path*`）から読まれる。値の前後の空白・改行は落とす（`enforce` 以外は観測）。`INTERNAL_API_KEY`・`INTERNAL_API_KEY_NEXT` も関門の側で前後の空白・改行を落として比べる |
| `SUPABASE_ANON_KEY` | サーバー側（`api/_lib/sbRelay.js`・`pageHead*.js`）が匿名キーで読む。画面用の `VITE_SUPABASE_ANON_KEY` と同じ種類の鍵 |
| `SUPABASE_DB_URL` | 本番 DB への直の接続。`scripts/db/db-apply.js`（db-apply の承認の後だけ。作り手は使わない）。CI の secret |
| `SUPABASE_ACCESS_TOKEN` | Supabase の管理 API。`scripts/analysis/data-health-report.js` |
| `CRON_SECRET` | `api/cron/*` を Vercel Cron だけが呼べるようにする合言葉（Vercel が自動で付ける）。Production |
| `SNS_HUB_BASIC_AUTH_USER` / `SNS_HUB_BASIC_AUTH_PASSWORD` | 管理用の `/api` の Basic 認証（`api/_lib/adminAuth.js`）。Production のみ・Sensitive |
| `YOUTUBE_ANALYTICS_CLIENT_ID` / `_CLIENT_SECRET` / `_REFRESH_TOKEN` | YouTube Analytics の読み取り用の OAuth（`api/cron/sns-daily.js`・`api/_lib/snsTokenHealth.js`）。投稿用の `YOUTUBE_*` とは別の同意 |
| `SNS_YOUTUBE_ROUTINE_FIRE_URL` / `_TOKEN` | YouTube 側の Routine を起動する URL と鍵（`verify-sns-existing-fixes.js` が参照） |
| `GA4_PROPERTY_ID` | GA4 のプロパティ ID（`api/cron/sns-daily.js`・`scripts/analysis/*`・`scripts/growth/collect-ga4-daily.js`）。`GA4_HOST` は集計する host の絞り込み |
| `SEARCH_CONSOLE_SITE_URL` | Search Console のサイト（`scripts/submit-sitemap.js`・`scripts/analysis/gsc-*`） |
| `INDEXNOW_KEY` | IndexNow（Bing 等）への URL 通知の鍵。`api/indexnow-key.js` が同じ値のファイルを配る（`scripts/lib/indexNow.js`） |
| `SLACK_WEBHOOK_URL` / `SLACK_DIGEST_WEBHOOK_URL` | Slack への通知（`api/cron/*`・`scripts/lib/linearIssueGate.js`・`scripts/sns/*`）。値は Sensitive |
| `VERCEL_DEPLOY_HOOK` | 定時の本番の再配備の Deploy Hook（`scripts/daily/morning-init.js`・`scripts/lib/deployHookPolicy.js`）。CI の secret |
| `GITHUB_TOKEN` / `GITHUB_REPOSITORY` / `GITHUB_RUN_ID` / `GITHUB_OUTPUT` ほか `GITHUB_*` | GitHub Actions が自動で入れる（`scripts/lib/jobWatch.js`・`scripts/db/db-apply-notify.js`）。手元では要らない |
| `LINEAR_API_URL` | Linear の API の向き先の上書き（`scripts/linear-cli.js`）。ふだんは置かない |
| `PAGE_HEAD_KINDS` | ページごとの head を生の HTML に差し込む種類の一覧（`api/_lib/pageHeadMiddleware.js`、ADR-0114）。Vercel の環境変数 |
| `PAGE_HTML_ENABLED` | "1" のときだけ生の HTML の本文を出す（`api/_lib/pageHtml.js`・`api/_lib/pageHtmlRoute.js`）。Vercel の環境変数 |
| `PAGE_HTML_KINDS` | 本文を出す種類の一覧（`venue`・`today`・`top`。`api/_lib/pageHtmlRoute.js`、`docs/design/raw-html-body/design.md`）。選手ページの `racer`・`racer:N` は差し込みの実装が入ってから効く（ADR-0114 の 2026-12-29 追記）。Vercel の環境変数 |
| `VERCEL` / `VERCEL_ENV` / `VERCEL_REGION` / `VERCEL_GIT_*` | Vercel が自動で入れる。ビルド・関数が本番か Preview かの分岐に読む |
| `TZ` | `scripts/*` の日付の計算を JST にそろえる（多くの入口が自分で `Asia/Tokyo` に設定する） |
| `VITE_SNS_CAPTURE` | SNS 動画用の撮影モード（`src/main.jsx`）。ふだんは置かない |
| `RACER_SNAPSHOT_FORCE_RENDER` / `_LIMIT` / `_SOURCE_ORIGIN` / `BOT_SNAPSHOTS_ON_PREVIEW` / `BOT_PARITY_ORIGIN` | ボット向け HTML の生成・照合の調整（ADR-0032・0089）。手で描き直すときだけ置く |
| `DB_APPLY_DRY_RUN` | db-apply の試し実行（`scripts/db/db-apply.js`） |
| `RYUJIN_MAKER_APP_ID` / `RYUJIN_MAKER_KEY_FILE` / `RYUJIN_MAKER_KEYCHAIN_*` | 作り手用 GitHub App の身元（`scripts/maintenance/ryujin-maker-token.js`）。値は Mac の Keychain 等に置き、リポジトリには置かない |
| `RYUJIN_COSTS_DIR` / `RYUJIN_PROGRESS_DIR` / `RYUJIN_CRON_WATCH_DIR` / `RYUJIN_ACTIONS_FRESH_DIR` | 非公開の置き場（`~/.config/ryujin/private/` 等）の向き先の上書き。保守の道具が読む |
| `SKIP_RESULTS_ON_GHA` / `SKIP_RACE_INFO_ON_GHA` / `SKIP_KFILE_ON_GHA` / `SKIP_EXHIBITION_ON_GHA` | GitHub Actions 上のスクレイプの一部を止める（`scripts/daily/scrape-scheduled.js`） |
| `POIROT_PYTHON` / `MYCROFT_PYTHON` / `PYTHON` | 予想の生成が呼ぶ Python の場所（`scripts/daily/generate-*-predictions.js`） |
| `SNS_SHORTS_BASELINE` / `SNS_APPROVAL_POSTED_BASELINE` / `VERIFY_PRODUCTION` | verify の試験用の調整（`scripts/maintenance/verify-*.js`）。本番の動きには効かない |

上に無い変数（`OUT_DIR`・`FROM`・`TO`・`PCC_*`・`GUARD_CLOCK_*`・`BOA845_*`・`ANALOGY_*` 等）は、1つのスクリプトか試験の中だけの調整で、使い方は読む側のファイルの頭の注釈が正。`SUPABASE_SERVICE_ROLE_KEY` は `verify-pr-lane.js` の試験の文字列にだけあり、実際には読まない。

調べ方（2026-12-20）: `process.env.*`・`import.meta.env.*` を `src/`・`api/`・`scripts/`・`middleware.js` で grep。値は書かない。表の行を足すとき、読む場所のファイル名を添える。

ローカルは `.env.local`、本番は Vercel環境変数で管理。
