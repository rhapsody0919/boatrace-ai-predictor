# ADR 0116: 画面の読み取りを、表ごとに CDN でキャッシュする中継（/api/sb）へ寄せる

## ステータス

採用（2026-12-02。オーナーが窓口で「この設計で進めてよい」）。設計の正本は [docs/design/data-cdn-cache/design.md](../design/data-cdn-cache/design.md)。審査は system-architect（再審査を含む）・seo-marketer（2026-12-02）。

関係する ADR: [ADR-0103](./0103-api-same-site-only.md)（/api の関門。決定5の回数の上限の前提をこの ADR が改める）、[ADR-0089](./0089-bot-html-for-daily-pages.md)（ボット向け HTML。変えない）、[ADR-0114](./0114-per-page-head-in-raw-html.md)（生の HTML の head。変えない）、[ADR-0069](./0069-query-error-propagation.md)（失敗をデータなしにしない）、[ADR-0106](./0106-batched-production-release.md)（1日3回の配備）。

## 背景

- 画面はブラウザが Supabase の PostgREST を匿名キーで直接呼ぶ。キャッシュは各ブラウザのメモリと localStorage（`src/services/core.js` の `withCache`）だけで、初めて来たブラウザ（JS を動かすボットは毎回これ）には効かない
- 11/30 は1つのスクレイパーで画面の Supabase の件数が大きく増えた（窓口の query_logs。実数は `~/.config/ryujin/private/data-cdn-cache/`）。PV を増やすと、Supabase の転送量・ログの取り込み（Pro 20GB 込み、超過 $0.50/GB、2027年の初めから課金）・DB の負荷が PV に比例して増える
- 本番の実数（2026-12-02、窓口）: 1日の中で同じ URL が繰り返される割合は日次の集計の表で 80〜99%。ログ1行は約3.5〜4KB。Vercel の CDN Requests は定額の枠に余裕がある（実数・割合は `~/.config/ryujin/private/data-cdn-cache/`）

## 決定

1. **読み取りの中継** `/api/sb/rest/v1/<表>`・`/api/sb/rest/v1/rpc/<関数>`（Edge 関数）を置く。GET・HEAD だけ。許可の一覧（表・関数・クエリの引数の名前・受ける Accept と Prefer の値）の外は 400 か 404（no-store、自分で拒んだ印 `x-sb-relay-reject` を付ける）。匿名キーは関数が付け直し、サービスキーは使わない。返す header は許可の一覧だけ
2. **TTL は表の区分で決める**（正本は中継の方針のモジュールの1か所。区分と値は設計 §2.3）。URL の `race_id` が全部今日（JST）より前なら過去の TTL（上限 21600 秒）。0件の応答は短く（15秒）。成功は `public, max-age=0, s-maxage, stale-while-revalidate, stale-if-error=3600`、失敗は no-store
3. **CDN のキーは URL だけ**。応答の形を変える header（Accept・Prefer）と HEAD は、画面の fetch がクエリの印へ移し、中継が header に戻して印を消す。Vary に頼らない
4. **画面の振り分けは `src/services/supabaseClient.js` の1か所**で、表の名前で決める（select だけ。書き込みは直）。RPC は許可の関数にだけ GET を付ける。中継の 5xx・ネットワークの失敗・403・自分で拒んだ印の応答は1回だけ直で取り直し、回数を記録する。Queries のファイルは変えない
5. **関門（ADR-0103）を中継にも掛ける**。関門の強制（enforce）は、中継に検索ボットの要求が来て通ることと、中継の拒む候補（would_deny）が0に近いことを確かめてから入れる
6. **ADR-0103 決定5の改め**: IP ごとの回数の上限は、中継で画面1ページの /api の要求が最大約60本に増える前提で、中継を載せた後の実測から決める。検索ボットは上限の外
7. **段で広げる**: 段1は中継だけを出す（画面は切り替えない）。段2で日次・不変の表だけを切り替える。全部の表へ広げるのは、ボットの日の CDN の本数と Observability の費用を段2の後に見てから。Supabase への要求には印 `x-client-info: boatai-sb-relay` を付け、効き目はこの印で数える

## 却下した選択肢

- **vercel.json の外部 rewrite のキャッシュ（関数なし）**: 表・引数・header の制限ができず、TTL をパスの形でしか分けられない
- **束ねる API（部品ごとの関数で既存の問い合わせを回す）**: `src/services` は Vite の `import.meta.env` と単一の client に依り、api から呼べない。作り直しが大きい。重い部品は RPC にまとめて中継に載せる方を先にする
- **定時に JSON を書き出す**: 分単位の値に向かず、見られないレースの分も払う。過去レースの長い尾が問題になったら再検討
- **Supabase 側の応答のキャッシュ**: 公式の料金・機能のページで PostgREST の応答のキャッシュが見つからない

## 影響と限界

- お金はほぼ差し引き0（中継の要求は HIT でも middleware が動き、Function Invocations と関門のログの Observability Events が乗る。設計 §0 の改め）。得は Supabase の負荷が PV に比例しないこと
- 1回ずつ別のページを取るクローラーには効かない（Vercel Firewall で止める。オーナーの設定）
- 本番の Supabase の件数のうち画面は約1/3。自分のバッチ・関数（約41%）は範囲外で、別の作業で減らす
- データは表ごとの TTL の分だけ古くなり、同じブラウザの `withCache` の上に重なる（日次の表で最大約50分）
- claude/ の枝は Preview を作らないので、HIT と配線は本番に出してから確かめる

## 追記（2026-12-28）: Supabase の 5xx は直で取り直さない

窓口の審査（system-architect、2026-12-28）を通した。

中継や予測 API の 5xx の後に直で読み直すと、原因が DB のとき、弱った DB に同じ読みが重なる。

1. **決定4 の改め**: 中継は Supabase が status 500 以上を返したときの 502 に印 `x-sb-relay-upstream`（値は上流の status）を付け、画面は印つきの応答を直で取り直さず、失敗の表示にする。ほかは今までどおり（取り直す物も取り直さない物も増やさない）。502 の本文には上流の error code だけを残す
2. **`/api/predictions` にも同じ決まり**: Supabase の RPC が status 500 以上のときだけ印を付け、画面は同じ RPC を直に呼ばない。ほかの失敗は今までどおり直で1回呼ぶ。失敗の応答は no-store
3. **[ADR-0113](./0113-race-facts-two-era-rows-behind-racer-rpc.md) の系の 57014 の取り直しは、名指しした関数だけの例外**。`get_racer_runs` の打ち切りだけを1回取り直す（`src/pure/retryOnStatementTimeout.js`、docs/design/racer-runs-rpc-speed/db-draft.md の U）。ほかの関数・表へ広げない

上流が 5xx を返さずに応答しない形で詰まるとき（届かないとき）は、今までどおり直で取り直す。
