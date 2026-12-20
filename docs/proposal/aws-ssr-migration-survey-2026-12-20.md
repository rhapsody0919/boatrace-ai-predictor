# Vercel・Supabase から AWS へ、SPA から SSR への移行の調査（要約、2026-12-20）

調査だけで、移行は決めない。実額・使用量の数字は非公開で `~/.config/ryujin/private/infra/aws-migration-2026-12-20.md`（この要約は実額を含まない）。移すとしても部品化と /my の完了の後（オーナー 2026-12-20）。

## 結論

1. **費用のための AWS 移行は推さない**。今の請求は Vercel（定額＋小さな従量）と Supabase Pro の定額が中心（Supabase の実請求は未検証）。AWS の3案（Lambda・ECS・App Runner）の見積もりは今と差が小さく、判断を動かさない（Lambda はメモリを 512MB〜2GB のどれにするかで幅が大きく、下回りうる。ECS は常時起動と ALB の固定費が乗る）。なお Vercel の Fluid も I/O 待ちの間は Provisioned Memory を払い、有利なのは同時の要求でインスタンスを分け合う点（単発の cron では差が小さい）。作り直しは関数 116 本・cron 98 行・middleware（205行）・環境変数。
2. **SEO と体感速度の本題は別にある（仮説）**。(a) 生の HTML に本文が無い（ADR-0114 は head だけ）。ただし Google は描画して索引している実測があり（docs/knowledge/seo.md）、順位への効き目は未検証。確かなのは JS を動かさない取得器と描画の失敗への強さ。(b) DB（Supabase）が ap-southeast-2（シドニー）で、利用者は日本。画面の読みは中継（ADR-0116）の HIT なら日本の近くで返るので、計測は HIT と MISS に分ける。どちらも AWS に移さなくても進められる。
2'. **Vercel の CDN の定額の段の境目にいる可能性**（サンプルは下限かつグランプリ開催中で高い側）。超えると次の周期から上の段へ上がり、費用が1段動く。PV を増やす施策・ADR-0116 の段2とセットで見る。今の周期の使用量はオーナーの請求画面で確かめる（未検証）。
3. **SSR は置き場に依らない形で作る**。推奨は S0（今の延長で上位のページの種類から本文を生の HTML に入れる。既存の提案 `docs/proposal/static-html-for-all-racer-blog.md` の案 B1 が土台で、CLS・LCP の悪化の危険と測定の計画をそこに合わせる）→ 順位・クリック・CLS・LCP を前後で測る → S1（React Router v7 の framework mode、Node で動く）。Next.js は推さない。
4. **二度作り直さない順**: ① 取得を少ない本数に（ADR-0116 の中継・RPC）② DB のリージョンの判断（先に日本からの往復を測る）③ SSR ④ ホスティングの移し替え（要るなら）。
5. **今の中で下げる手**（設定と小さな変更。請求額で見ると効きは小さい見込み）: Observability の事象（定額の段が込みで持つ疑いがあり効かない可能性）、ビルドの分、Fast Origin Transfer、自前バッチの本数、請求額と実効額の差の確認（Pro のクレジットと定額の込みで説明がつく仮説）。

## 構成案の比較（単価は 2026-12-20 に公式の価格表を読んだ。使用量は実測の目安）

| | 今 | A: S3＋CloudFront＋Lambda | B: CloudFront＋ECS Fargate＋ALB | DB を RDS/Aurora へ |
|---|---|---|---|---|
| 費用の見込み | 基準 | 差は小さい（Lambda の実行時間が未実測で幅が大きく、下回りうる） | 差は小さい（常時起動と ALB が乗る） | 基準より高い |
| 運用の手 | 少 | 中 | 大 | 大 |
| 作り直し | — | 関数・cron・middleware | 同＋サーバー化 | 画面の取得層の全部（PostgREST・RLS 142表・RPC を失う） |
| 判定 | 維持 | 費用では動かさない | 費用では動かさない | 推さない |

出典: CloudFront https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/ ・ Lambda・Fargate・ALB・RDS・EventBridge の価格表（`https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<サービス>/current/ap-northeast-1/index.json`）・ Vercel https://vercel.com/docs/plans/pro-plan ・ https://vercel.com/docs/pricing/flat-rate-cdn ・ https://vercel.com/docs/functions/usage-and-pricing ・ Supabase https://supabase.com/pricing

## 移す場合の手順・止まる時間・戻し方（system-architect の審査で改訂。移すと決めるなら ADR-0066・0103・0106・0114・0116 を置き換える新しい ADR が要る）

| 対象 | 移し先 | 危険 |
|---|---|---|
| 静的配信・rewrite・headers | S3＋CloudFront | CloudFront は `Vercel-CDN-Cache-Control` を解釈せず、既定 TTL で貯めるのでボット向け HTML が人に返りうる。rewrite は viewer-request、キャッシュキーは書き換え後の URI。ADR-0089 の MISS→HIT・取り違えの確認をやり直す |
| middleware.js（役は6つ） | エッジは UA の rewrite だけ。head の差し込み・API 関門はオリジンの Node | CloudFront Functions はネットワーク不可。Lambda@Edge は環境変数を持てない疑いで、`API_GATE_MODE`・`PAGE_HEAD_KINDS` の入切が成り立たない。`waitUntil` と `ipAddress()` が無く、IP は `CloudFront-Viewer-Address` を使う（X-Forwarded-For の先頭は偽れる）。パスの大小文字の違いで関門を外れる道を作らない |
| 関数 116 本（Edge 35 本） | Lambda か ECS（DB と同じリージョン） | `@vercel/functions` は 4 ファイル、`VERCEL_*` を 5 種読む。lease（90〜180 秒）は処理時間より短く、DB から遠い関数だと同じスロットが二重になりうる |
| cron 98 行（分の欄が1つの数でない物 25 行） | EventBridge Scheduler→関数 | 下の手順。exhibition は UA が `vercel-cron` でないと `waitUntil` に回し 202 を返すので、先に明示のフラグへ直す。Scheduler の再試行の既定は二重配信を起こしうる（未検証） |
| 配備の仕組み（ADR-0106） | 作り直し | release-dispatch・races-init・選手のスナップショットが Vercel の Deploy Hook・`VERCEL_*` に依る。取得の数えの `source:"vercel"` 直書きも直す |
| 環境変数 | SSM Parameter Store か Secrets Manager | `docs/setup/env-vars.md` は古く、コードが読む名前は約 40 種（表は 20 行）。env-vars.md の持ち主へ知らせる |
| Supabase の RLS・RPC | 移さない | 変更なし |
| Git 連携・配備 | GitHub Actions→AWS | OIDC の信頼の条件を `refs/heads/master` と承認つき environment に限る。そうしないと作り手の枝の workflow から本番の役割を取れる。vercel.json・AGENTS.md の固定（作り手が変えられない）はオーナーが変える。`verify-codex-no-preview.js` に当たる新しい検査が要る |

### cron の切り替え（1ジョブずつ）
1. 事前: exhibition の起動元の判定を明示のフラグにし、取得の数えの source を基盤から決める。
2. **AWS を先に有効にして重ねる**。二重起動は DB 側（`claim_scrape_slots` の SKIP LOCKED・ジョブの lease・`last_target_date`）で防がれる。`scrape_job_state.mode` は両基盤で共有されるので、片側だけを止める手段にならない。
3. その後に vercel.json の行を外す。crons の変更が効くのは次の定時の配備から（ADR-0106）。
4. 事後: 本番の版に入ったこと、`scrape_job_state` の `last_tick_at`・`last_success_at`、`scrape_slots` の窓内の取り逃し 0 を確かめる。

### DB を東京へ移す場合（別の提案にして審査し直す）
- Supabase の Storage を使っている（龍神ソナー・生 HTML の保管・集計 job・SNS 管理）。pg_dump は実ファイルを運ばないので、バケットの棚卸しと複写が要る。
- service worker は無く、接続先（URL・anon キー）はビルド時に束へ入る。開いたままのタブは期限なく古い DB を読み、エラーにならない。移す前の配備で版の確かめと再読み込みの案内を入れ、切り替えの後に古い DB の anon の SELECT を外す。
- 書き手を全部止める（Vercel の cron だけでなく GitHub Actions の定期 job、mode で止まらない監視 job、hq、オーナーの Mac）。
- dump に入らない物: ロールの設定（statement_timeout・safeupdate）、claude_ro のロール、イベントトリガー。移した後に `pg_roles.rolconfig`・関数の中身の hash・表ごとの件数を事前の控えと比べる。
- 関数も東京へ移り、Vercel の単価は syd1 より高い。

- 止まる時間・戻し方（すべて目安、根拠なし）: 静的・API は DNS の重み付けで 0〜数分。戻しは重みを戻し、AWS 側の cron を止め vercel.json の行を戻す（効くのは次の定時から）。Vercel のプロジェクトは 2 週間残す。

## 未検証（この調査で確かめていない）

- Supabase の実請求・egress・compute のサイズ（Supabase の MCP が接続失敗。管理画面で）
- Vercel の請求額と実効額の差の理由
- Lambda の実行時間（GB秒）の実測
- 日本から Supabase（シドニー）への往復（中継の HIT と MISS に分けて）と、東京化の効果・停止時間
- 請求周期の CDN の使用量の位置と、請求額と実効額の差の内訳（Pro のクレジットと定額の込みの仮説）
- 2日の請求のサンプルがグランプリ開催中（高い側）で、月の換算に幅があること
- CloudFront の無料枠と flat プランの併用、Secrets Manager・CloudWatch の単価、Cloudflare・OpenNext の互換と費用
- 移行の工数（「数週間」は勘で根拠なし）
- Lambda@Edge の環境変数・EventBridge Scheduler の再試行の既定・Supabase の組織内のリージョン移動・E2E の録画の host・vercel.json で固定していない関数の今のリージョンは、公式の文書・設定で未確認

## 次にやること（オーナーの判断）

1. 設定だけで済む削減（Observability・Firewall）と請求の差の確認
2. 日本からの往復の計測（読み取りだけ）
3. S0 の着手の順は、12/8 の回復の判定の結果と ADR-0114 の「head の差し込みの効きを 4〜6 週見る」を出典に決める。S0 は ADR-0089 決定7（ボット向け HTML に生の値の一覧を入れない）・ADR-0114 決定1（head だけ）にぶつかるので、ADR-0114 への追記として審査にかけ、最初は決定7 の外のページの種類だけにする。「マウントで置き換え」は CLS が悪化しうるので前後で測る
4. 移すと決めた場合の前に、Vercel の上で先に直す物: exhibition の起動元の判定（UA→明示のフラグ）、取得の数えの source、`VERCEL_*`・`@vercel/functions` の境界の薄い層への閉じ込み
