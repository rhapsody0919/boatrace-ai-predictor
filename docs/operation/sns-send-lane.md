# SNS 配信の基盤レーンの引き継ぎ

SNS 配信の基盤レーン（範囲: sns-hub・`scripts/sns/push-*.js`・送信・計測・日の枠・TYPE_IMPL）の担当が、最初に読む要点。1行ずつの知見は [docs/knowledge/sns-send-ops.md](../knowledge/sns-send-ops.md)・[X の投稿の作り方](../design/x-post/how-to-make.md)（旧 x.md は [archive](../archive/x-knowledge-2026-10.md)）・[youtube.md](../knowledge/youtube.md) にあり、ここでは重ねない。ここにあるのは、仕組みの地図・本番の設定・未解決・見張りの手順。

## 仕組みの地図

| 投稿 | 作る所 | 送る所 | 承認 |
|---|---|---|---|
| /today の X（毎朝 7:00、文だけの型 v3。BOA-1314） | `scripts/lib/snsTodayPlanner.js`（cron `sns_auto_plan`、6:30 に下書き） | `scripts/lib/snsSendRunner.js`（cron `sns_send`、2分ごと） | 自動の承認者（`approve_sns_x_send`） |
| 全貌（X・YouTube 完全版・Shorts） | hq の作り手 → `scripts/sns/push-full-picture.js` | 同上 | 同上 |
| YouTube Shorts「節の機力」（1日1本、単独の Shorts） | hq の作り手（bundle.json＋mp4、型は `sns-video-studio/remotion/src/setsuKiryoku/`）→ `scripts/sns/push-setsu-kiryoku-short.js` | 同上 | 同上。旗 `sns_auto_send_control.setsu_kiryoku_short_enabled`（youtube の行、既定 false、193）が true のときだけ |
| YouTube Shorts【人気薄の1着】（毎朝 7:15 に1本、前日の結果） | hq の機械が `sns-video-studio/remotion/scripts/upset-win/daily.mjs`（選び・材料・声・mp4、型は `src/upsetWin/`）→ `scripts/sns/push-upset-win-short.js` | 同上（cron `sns_send` は 2026-11-04 から JST 7:00 から） | 同上。旗 `sns_auto_send_control.upset_win_short_enabled`（youtube の行、既定 false、200）が true のときだけ |
| 計測 | `sns_metrics`（投稿ごとの窓）・`sns_daily`（JST 10:00、`scripts/lib/snsDailyRunner.js`） | — | — |

- /today の本文: 見出し（`config/today-variants.json` の案 a・b を日の偶奇で）→ 空行 → 「今日の一覧はこちら：{UTM 付き URL}」→ 注目レース・区分・一覧 → 末尾は注意書き（#1769）。重み付けの長さは 600 台で、長文（`thread_length=1`、25,000 まで）として送る。10/19 以降、この長さで毎日送れている
- /today の画像: 龍神ソナーの図（`.af-hep .af-dark`）を最大4枚。`api/_lib/snsHeadless.js` の `captureElement` で、撮った後に位置を測り直し、上下の色が `--ryujin-navy-600` かを確かめる。合わなければ `screenshot_misframed`、CSS の変数が無ければ `screenshot_edge_color_missing`（#1802、BOA-1013）
- 全貌: bundle の版2（`bundle_version: 2`）で YouTube の Shorts を足す。Shorts は `parent_job_id` で完全版の公開を待ち、説明文の `{full_url}` を送る時に完全版の URL に置き換える（#1714、ADR-0094 の追記、マイグレーション 172 の `sns_auto_send_items.variant`）。契約の表は `docs/design/full-picture-remotion/handoff.md`「送信の道への受け渡し」
- 全貌の束の `channels`（例 `["youtube","shorts"]`）で X を外せる。外すと `x_text`・`full-x.mp4` を受けず、X の下書き・item・job と日の枠の確認（`sns_x_slot_room`）を作らない。完全版・Shorts の送る時刻は X があるときと同じ（BOA-1167）
- 節の機力の Shorts（BOA-1209、マイグレーション 193）: 題・説明欄は bundle の値のまま。push で型の検査（`checkBundle`）をもう一度通し、説明欄のリンクはその会場のページ（`/venue/{会場コード}`）ちょうど1つ。送る直前の表示の確認は画面の印 `venue`（`scripts/lib/snsScreenMarkers.js`）。1日1本（`sns_auto_send_items_setsu_day`）、final_gap は前夜と当日で同じ優勝戦を出さない。YouTube の日の上限（`daily_limit_youtube`）とクォータ（1 upload・104 units）は push でも数え、claim で DB が予約する
- 全貌の URL の UTM: `utm_campaign=race-full`・`utm_content=<race_id>`（YouTube は `utm_term=full|shorts`）。作り手が付ける（#1767）
- 節の機力の計測: 48h・7d は posted のトリガー（169）が全貌以外の型と同じく作る（Shorts `setsu_kiryoku_short`・X `setsu_kiryoku` とも変更なし）。`sns_daily` の YouTube Analytics（動画ごとの日次・pt3d）は format で絞らないので Shorts も入る。GA4 は Shorts の説明欄の会場のページのリンクにある utm_* と `landingPage` で下書きに結びつけ、投稿日と翌日の users・sessions を残す（`snsDailyRunner.js` の collectSetsuShort）。リンクに `utm_source`・`utm_medium`・`utm_content` のどれかが無ければ結びつけない（同じ会場のページへの別の投稿の流入を拾わない）。同じ会場・同じ utm が続く日は、その日の流入を当日の投稿に付ける。X の節の機力は本文にリンクが無いので GA4 の行は無い

## 本番の設定（2026-10-20〜21 にオーナーが適用）

| 表 | 値 |
|---|---|
| `sns_auto_send_control` | x・youtube とも `mode=auto`・`dry_run=false` |
| `sns_x_send_control` | `daily_limit_x=11`・`daily_limit_youtube=9`・`paused=false`・`expiry_minutes=30`・`max_source_age_seconds=14400`（2026-11-02 に読み取りで確認。10/20 の適用時は X・YouTube とも 3） |
| `sns_youtube_quota_control` | `verified=true`・`upload_limit=100`（videos.insert の別枠の既定）・`general_limit=10000`（Queries per day）。基準日は `sns_auto_plan` が live のときだけ `roll_sns_send_baselines` で進む |
| `scrape_job_state` | `sns_auto_plan`・`sns_send`・`sns_metrics`・`sns_daily` とも live |
| Linear の起票の関所 | 230件以上で止める（`scripts/lib/linearIssueGate.js`、AGENTS.md、#1708） |

止めるとき: チャネルだけなら `sns_auto_send_control.mode='manual'`、全部なら `sns_x_send_control.paused=true`。

## 未解決（2026-10-27 時点）

| チケット | 内容 | 状態 |
|---|---|---|
| BOA-1164 | 全貌の YouTube 完全版が `private_retained` で残り、要照合の知らせが止まらない | #2006 でマージ済み。マイグレーション 186 は 2026-10-27 に db-apply で適用済み（APPLIED.md、11/2 に本番の transition_sns_x_send に youtube_close_private があることを読み取りで確認）。残りの確認: sns_send の live で、job 0853d7d9・0883093d が cancelled・youtube_closed_deleted になるか、要照合の知らせが止まったか、verify-rpc-output-keys.js が通るかを見る |
| BOA-988 | YouTube 初回で見えた3点: 一度 reconcile（`post_outcome_unknown`）に落ちてから posted に戻った／posted の後も `youtube_stage=update_started`／埋め込み無効（oEmbed 401） | Backlog |
| BOA-981 | /today のまくりの行の図が、本文の注目の艇ではなく1号艇を強調する（/today の型の変更なので x-channel が要る） | Backlog |
| BOA-973 | YouTube の送信が太平洋時間の日付の境目（JST 16:00、11/1 から 17:00）をまたぐと、非公開のまま `youtube_quota_unconfirmed` で止まる | 2026-10-27 に Linear で見つからない（アーカイブか削除）。直っていない |
| BOA-998 | YouTube Analytics が視聴0の日に行を返さず、「未確定の可能性」の NULL のまま D−3 で固定される | 2026-10-27 に Linear で見つからない（アーカイブか削除） |
| BOA-929 | e2e の録画が 10/02 から撮り直されず、PR の e2e が本番へ素通しで揺れる | Backlog（このレーンの範囲の外） |

ほかに、決めていないこと:
- `sns_daily` の全貌の行は、同じレースの YouTube 2件（完全版・Shorts）を `race_id|platform` で1件に畳む。Shorts の訪問が完全版の draft_id に付く（`snsDailyRunner.js` の fpDraft）
- 完全版の item だけを止めると、Shorts は親を待ったまま期限で切れる（`stop_sns_auto_item` は full_picture の枝を持たない）
- Shorts の説明文の URL が押せるリンクになるかは、オーナーの実機の確認の結果を受け取っていない

## 計測を読むときの注意

- YouTube Analytics の反映は2〜3日遅れる。10/21 の動画は、10/23 の回では「行を返さない」、10/24 の回で値が入った。`sns_daily` は D−3〜D−1（PT）を毎日取り直す
- 動画ごとの指標は views・engagedViews・averageViewPercentage・averageViewDuration・subscribersGained（averageViewDuration は #1807）。Shorts のスワイプされた割合は公開の API に無く、近いものは engagedViews / views
- GA4 は Cookie 同意者だけを数える。/today の UTM つきの来訪は、10/18〜10/25 で0件。全貌の UTM の行は 10/24 に初めて1件出た。効き目は、GA4 の UTM の行と X の Post Analytics（オーナーが見る）を同じ日で並べる。X API は `url_link_clicks` を返さない
- GA4 の流入元の上位に、サイト内の部品の名前（`data_race_table` など）が出る。サイト内のリンクの utm_source が流入元を上書きしている（未対応、原因の箇所は未特定）

## 見張りの手順（読み取りだけで済むもの）

- /today: `scrape_job_state` の `sns_auto_plan` の `cursor->'today'` の events（outcome・reason）、`format='today_digest'` の下書きの `source_data.image_paths` と `sns_x_send_jobs`。画像は Storage の `sns-hub-media` から取って全部見る
- YouTube: `channel='youtube'` の `sns_x_send_jobs`（state・error_code・youtube_stage・parent_job_id）と `sns_youtube_quota_attempts`。公開かは watch ページの `isPrivate`・`isUnlisted`・`playabilityStatus` で見る（oEmbed は埋め込み無効で 401 になる）
- 計測: `sns_channel_daily`（source・utm_content・draft_id）と `scrape_job_state` の `sns_daily`・`sns_metrics` の last_report
- PR の `mergeStateStatus=BLOCKED` は、CI が緑でも `reviewDecision=REVIEW_REQUIRED` のことがある（2026-10-21 以降）。オーケストレーターかオーナーの承認が要る
