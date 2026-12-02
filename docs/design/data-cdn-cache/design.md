# 画面のデータ取得を CDN でキャッシュする設計（アクセスに比例しない Supabase）

状態: 設計（未承認）。2026-12-02。実装は承認の後。この PR は docs だけで、コード・`vercel.json`・DB は変えない。
依頼: オーナー 2026-12-02「データのキャッシュの設計は、作業として立ててよい」（窓口経由）。
関係: [ADR-0066](../../adr/0066-scraping-execution-consolidation-to-vercel.md)（取得は Vercel Cron の共通ラッパ）・[ADR-0089](../../adr/0089-bot-html-for-daily-pages.md)（ボット向け HTML）・[ADR-0103](../../adr/0103-api-same-site-only.md)（/api の関門）・[ADR-0114](../../adr/0114-per-page-head-in-raw-html.md)（生の HTML の head）・[cache-strategy.md](../../reference/cache-strategy.md)（Cache-Control の正本）・[public-api-lockdown](../public-api-lockdown/plan.md)。

## 0. 目的と結論

- 目的: PV を月100万に増やしても、Supabase への問い合わせ（転送量・ログの取り込み・DB の負荷）が PV に比例して増えない形にする。JS を動かすボットが来ても同じ
- 今の作り: ブラウザが Supabase の `/rest/v1`・`/rpc` を匿名キーで直接呼ぶ。キャッシュは各ブラウザのメモリと localStorage（`src/services/core.js` の `withCache`、30分／過去レース7日）だけ。初めて来たブラウザ（ボットは毎回これ）には効かない
- **推奨**: 読み取りの中継（Edge 関数 `/api/sb/*`）を Vercel の CDN の後ろに置き、表ごとの TTL（数十秒〜1日）で共有のキャッシュにする（案 A1）。画面の取得コードは変えず、`src/services/supabaseClient.js` の読み取り用の client の行き先だけを領域ごとに切り替える。重い部品は後の段で1本の API に束ねる（案 A2）。乱暴なボットは Vercel の Firewall で止める（案 D、オーナーの設定）
- **最初に移す領域: motor（レース詳細の初期表示で走るモーター集計 `getRaceMotorBreakdown`）**。1回の表示で約22〜30本と最大の塊（コードからの見積もり、未計測）、中身は日次〜レースの確定ごとにしか変わらず、同じ会場の同じモーターの問い合わせは別のレースの表示とも同じ URL になる
- 正直な限界: CDN は「同じ URL の2回目以降」にしか効かない。1回ずつ別のページを取るクローラーには効かない（1回目は今と同じ本数が Supabase へ行く）。それには束ね（A2）・Firewall（D）・過去レースの書き出し（C）が要る

## 1. 今の流れと推奨の流れ

```mermaid
flowchart LR
  subgraph 今
    B1[ブラウザ・ボット] -- "1ページ 約60〜70本（レース詳細、見積もり）" --> S1[(Supabase<br/>PostgREST)]
    B1 -. "HTML・JS" .-> V1[Vercel CDN]
  end
  subgraph 推奨（A1）
    B2[ブラウザ・ボット] -- "同じ本数（GET）" --> C2[Vercel CDN<br/>表ごとの s-maxage]
    C2 -- "HIT: Supabase に行かない" --> B2
    C2 -- "MISS・期限切れ（swr で裏で）" --> F2["Edge 関数 /api/sb/*<br/>許可の表・GET だけ<br/>匿名キーを付け直す"]
    F2 --> S2[(Supabase)]
  end
```

Supabase への本数は「PV × 本数」から「URL の種類 × TTL ごとの取り直し × CDN の地域の数」に変わる。PV が増えても後者は増えにくい。

## 2. 棚卸し（画面ごとの問い合わせ）

本数はコードを辿った見積もり（2026-12-02、Explore 役）。手元で通信を数えてはいない（未計測。実装の段0で数える）。依頼の前提の「1ページ約16件」とは食い違う。どちらが正しいかは段0の計測で決める。

### 2.1 本番の実数（窓口の query_logs、edge_logs、referer が boat-ai.jp、UTC 日）

| | 11/28（普通の日） | 11/30（ボットの日） |
|---|---|---|
| Supabase の全件 | 626,791 | 1,727,906 |
| うち referer が boat-ai.jp | 205,736 | 604,148 |

| パス | 11/28 件数 | URL の種類 | 種類÷件数 | 11/30 件数 | 種類÷件数 |
|---|---|---|---|---|---|
| race_entries | 59,437 | 10,902 | 18% | 160,123 | 29% |
| race_results | 28,675 | 5,594 | 20% | 84,312 | 26% |
| venue_motor_stats | 18,582 | 3,543 | 19% | 65,643 | 20% |
| racer_period_stats | 15,673 | 1,631 | 10% | 26,467 | 23% |
| exhibition_data | 14,557 | 3,462 | 24% | 39,120 | 34% |
| races | 9,006 | 1,296 | 14% | 35,501 | 19% |
| race_start_timings | 7,149 | 1,910 | 27% | 24,340 | 35% |
| race_series | 4,425 | 259 | 6% | 14,513 | — |
| venues | 4,040 | 15 | 0.4% | 15,670 | — |

- 1日の中で同じ URL が繰り返される割合（1−種類÷件数）は、上位5パスで 76〜90%（11/28）、66〜80%（11/30）。**これが CDN のヒット率の上限の目安**。実際は TTL（短い表ほど取り直す）と CDN の地域ごとのキャッシュで下がる（未計測）
- RPC は今 POST で引数が本文にあり、種類を数えられない（下の 4.3 で GET にする）
- 応答のバイト数は chunked で記録が無く、転送量の内訳は出せない（未計測）

### 2.2 画面ごと（初期表示、キャッシュの無いブラウザ）

| 画面 | Supabase 直 | /api（CDN 済み） | 重い所 |
|---|---|---|---|
| レース詳細 `/race/:id`（当日・締切前） | 約62〜72本 | 3本（predictions×2・analogy/facts） | モーター集計 約22〜30本（`motorQueries3.js:143`）、`prefetchRaceAnalysisData` が既定のタブに関係なく11の取得を始める（`src/hooks/useRaceAnalysisData.js:81`）、6艇の期別成績×6（`racerQueries.js:266`） |
| レース詳細のタブ | 直前 約30本、モータ 約40〜80本、今節 約8本 | オッズ（`/api/odds/live`） | モータのタブの使用履歴×6 |
| 選手 `/racer/:id` | 約30〜45本 | — | 成績表・会場別（race_entries のページ送り） |
| 会場 `/venue/:code`（当日） | 約6本＋スクロールで約20本 | 3本 | 今節のモーター（`motorQueries9.js:68`） |
| トップ `/` | 2本 | 1本（races/today） | — |
| `/today`・`/races`・`/accuracy` | 0〜2本 | 0〜1本 | 既に日次の表と CDN の API |
| 分析 `/winning-technique` | 2本（タブで増える） | — | formranking は2週間の race_entries を全部ページ送り |

### 2.3 データが変わる頻度（取り込みの cron から）

| 区分 | 表 | 変わる時 | 置く TTL（案） |
|---|---|---|---|
| 締切前後の生の値 | exhibition_data・race_original_exhibition*・race_results・race_start_timings・race_odds・race_odds_final・race_pit_* | 毎分（展示は発走33〜7分前、結果は発走+5〜90分） | s-maxage=30, swr=30 |
| 当日の出走表 | races・race_entries・race_conditions・predictions | 朝と発走60分前 | s-maxage=120, swr=60 |
| 日次の集計 | venue_motor_stats・motor_pretest_stats・racer_period_stats・race_series・*_technique_stats・top_start_stats・exhibition_time_top_stats・st_course_baseline・nige_* ・racer_series_points | 1日1〜3回 | s-maxage=600, swr=600 |
| ほぼ不変 | venues・venue_motor_start_dates・racer_profiles・racer_grade_cache | 年〜月 | s-maxage=3600, swr=86400 |
| 過去のレース | URL の race_id が全部、今日（JST）より前の日付 | 翌朝の kfile-sync（JST 7:00・12:00）の補完まで | s-maxage=3600（当日の翌日）、2日以上前は 86400 |

- 今の画面も同じブラウザでは最大30分古い値を見せている（`withCache` の当日 TTL）。上の TTL はそれより短い。ただし「別の人が取った値」を見せる点が新しい（5.2）
- 過去レースを翌日に 86400 にしないのは、kfile-sync が前日の actual_course・4〜6着を後から足すため（ADR-0066 改訂1。過去日の TTL の誤りは `api/_lib/predictionsCache.js` の注記にも前例がある）

## 3. 案の比較

費用の単価は 2026-12-02 に公式で確かめた値（出典は 7）。「目安（根拠なし）」は計算の前提が未計測の物。

| 案 | 中身 | Supabase の本数 | 費用の形 | 新しさ | 作る量（目安） | 壊れ方 | 移し方 | 1回ずつ取るボット |
|---|---|---|---|---|---|---|---|---|
| **A1 読み取りの中継**（推奨） | Edge 関数 `/api/sb/rest/v1/*` が GET を許可の表だけ Supabase へ中継し、表ごとの s-maxage を付ける。画面は読み取りの client の行き先を変えるだけ | URL の種類×取り直しに比例（PV に比例しない） | Vercel: CDN の要求 10M/月まで込み・超過 $2/1M、Fast Data Transfer 1TB 込み。MISS のときだけ関数（$0.60/1M＋CPU）。middleware は HIT でも毎回動く（5.4） | TTL の分だけ遅れる（30秒〜10分） | 関数1本＋TTL の表＋client の切り替え。2〜3 PR | 中継が落ちると画面のデータが全部落ちる → `stale-if-error` と直への戻り（5.3） | 領域ごとに client を差し替え（motor → race → racer …） | 効かない |
| A2 束ねる API | レース詳細の部品（モーター集計など）を1本の関数にし、中で既存の問い合わせを回して1つの JSON を返す | 部品×TTL | CDN の要求が1部品1本に減る（A1 は部品の中の本数のまま） | 同上 | 大きい。`src/services` の関数は Vite の `import.meta.env` と単一の client に依るので、api から呼ぶには client を引数で渡す形への作り直しが要る（AGENTS.md「scripts・api から src を import するのは src/pure 等だけ」） | 部品ごとに 503・前回の値 | 重い部品から1つずつ | 1回目も Supabase の本数は同じ（中で同じ数を引く）。CDN の要求は減る |
| A3 vercel.json の外部 rewrite のキャッシュ | 関数なしで `/sb/*` → Supabase へ rewrite し、`x-vercel-enable-rewrite-caching` と `CDN-Cache-Control` を付ける | A1 と同じ | 関数の費用なし | TTL はパスの形でしか分けられない（過去レースの判定ができない） | `vercel.json` だけ。ただし作り手は `vercel.json` を変えられない（AGENTS.md 安全の4） | 表の許可・GET の限定ができない（中継の口が広い） | 一度に全部 | 効かない |
| B1 Supabase の RPC で束ねる | 部品ごとの RPC（例: モーター集計を1本） | 1部品1本に減る（PV には比例のまま） | ログの行が減る。転送量はほぼ同じ | 今と同じ（キャッシュなし） | マイグレーションが要る（作り手は案だけ `db-draft.md`） | RPC の誤りは本番 DB で直す | RPC ごと | 本数は減る |
| B2 Supabase の応答のキャッシュ | PostgREST の応答を Supabase 側でキャッシュする機能 | — | — | — | 公式の料金・機能のページで見つからない（cached egress は Storage の Smart CDN だけ）。確かめていない | — | — | — |
| C 定時に JSON を書き出す | Vercel Cron（ADR-0066 の共通ラッパ）が当日の一覧・過去レースの束を JSON にして Vercel Blob か Supabase Storage（Smart CDN、cached egress $0.03/GB）へ書く | 定時の回数だけ（PV に無関係） | 書き出しの関数・保存。見られないレースの分も払う | cron の間隔（分〜日）。分単位の値には向かない | 大きい。ジョブ・保存先・鍵（書き込みの鍵を Vercel の関数に置く） | 書き出しが止まると古いまま → 監視が要る | 過去レース・一覧から | **効く**（過去レースは1回目から Supabase に行かない） |
| D Vercel の Firewall | 乱暴なボット（11/30 の GTT の ASN・UA）を deny か challenge | ボットの分が0 | 設定だけ | — | 設定（オーナー） | 誤って人を止める | — | **効く** |

### 3.1 1M 回の要求あたりの単価の比べ（目安）

| | Supabase 直 | Vercel CDN の HIT |
|---|---|---|
| 要求の数 | 課金の項目なし（ログ1行） | CDN の要求 $2/1M（10M/月まで込み）＋middleware $0.60/1M |
| ログの取り込み | 1行の大きさ×$0.50/GB（20GB/月まで込み、課金は 2027年の初めから）。1行の大きさは未計測 | Vercel の観測の範囲（Supabase に入らない） |
| 転送量 | $0.09/GB（250GB/月まで込み） | Fast Data Transfer $0.15/GB〜（1TB/月まで込み） |
| DB の CPU・IO | 本数に比例 | 0 |

要求1本あたりの単価は大きくは変わらない（目安。ログの1行の大きさと応答の平均の大きさが未計測）。CDN の得は (1) Vercel の込みの量（10M 要求・1TB）が Supabase の込み（250GB・20GB）より大きい、(2) DB の負荷が PV に比例しない、(3) Supabase の Pro の込みの量を超えた時の上振れが止まる、の3つ。**本数そのものを減らす（A2・B1）のは別に要る**。

## 4. 推奨の設計（A1）

### 4.1 中継の関数 `api/sb/[...path].js`（Edge）

- 受けるのは GET（と HEAD）だけ。POST・PATCH・DELETE は 405（書き込み `site_feedback`・`analogy_feedback` は今のまま Supabase 直）
- パスは `rest/v1/<表>` と `rest/v1/rpc/<関数>` だけ。表と関数は許可の一覧（TTL の表と同じ1か所。2.3）に無ければ 404・no-store。一覧の外を中継しない
- 匿名キーは関数が付け直す（`SUPABASE_ANON_KEY`。サービスキーは使わない。権限は今の画面と同じ）。ブラウザの `apikey`・`Authorization` は外して捨てる（Vercel の CDN が Authorization 付きの要求をキャッシュするかは公式で確かめられなかった。未確認。送らない形にして問いを消す）
- 応答: 200 は `Cache-Control: public, max-age=0, s-maxage=<表の値>, stale-while-revalidate=<表の値>, stale-if-error=3600`。4xx・5xx は no-store。PostgREST の `Content-Range` 等のヘッダはそのまま返す（supabase-js の count が読む）
- TTL の決め方: 表の区分（2.3）。URL の `race_id` の値（`eq.` と `in.(...)`）を全部読み、全部が今日（JST）より前なら過去の TTL。読めない・混ざるときは表の区分のまま（短い方へ倒す）
- 失敗を「データなし」にしない（AGENTS.md）: Supabase の 5xx・タイムアウトはそのまま 5xx で返し、画面は今の `InlineFetchError` で出す

### 4.2 画面の側（`src/services/supabaseClient.js`）

- `supabase`（今の、直）に加えて `supabaseCached` を作る。行き先は `${location.origin}/api/sb`、鍵の header を外す `global.fetch` を持たせる。`throwOnError` の包みは同じ
- 領域の Queries は `import { supabaseCached as supabase }` に1行を変えるだけで移る（領域ごとの PR）。戻すのも1行
- localStorage の `withCache` はそのまま残す（同じ人の2回目は今どおり通信0）
- 環境変数で全体を直へ戻せるようにする（`VITE_DATA_CACHE=off`。配備が要るので即時ではない。即時の止め方は 5.3）

### 4.3 RPC を GET にする

- RPC は今 POST で CDN に載らない。PostgREST は STABLE・IMMUTABLE の関数を GET で呼べる。レース詳細の RPC（`get_race_st_predictability`・`get_race_return_rate`・`get_racer_front_taking_counts`・`get_course_win_rate_baseline` 等）は定義が STABLE（`docs/db-migration/` の各 SQL で確認。本番の `pg_proc.provolatile` は未確認）
- supabase-js の `.rpc(name, args, { get: true })` に変える。引数が URL に入るので、配列の引数（racer_ids 等）は並びを決めて渡す（同じ問いが同じ URL になるように）

### 4.4 最初の1領域: motor（レース詳細のモーター集計）

- 対象: `getRaceMotorBreakdown`（`src/services/motorQueries3.js:143`）が呼ぶ motorQueries・motorQueries2・motorQueries3 の読み取り。表は race_entries・race_results・races・venue_motor_stats・venue_motor_start_dates・motor_pretest_stats
- 選んだ理由: レース詳細の初期表示で一番本数が多い（約22〜30本、見積もり）／問い合わせのキーが会場・モーター番号・期間で、同じ会場の別のレースの表示と URL が重なる（ヒットしやすい）／中身は日次の集計と確定した結果で、600秒古くても表示の意味が変わらない／venue_motor_stats は上位5のパス（11/28 18,582件・種類 19%）
- 段0（計測）: 手元の dev と録画（STRICT）でレース詳細の要求の本数を数え、2.2 の見積もりを実数に置き換える
- 段1: 中継の関数・TTL の表・`supabaseCached`・motor の切り替え。確かめ: 手元で `x-vercel-cache` は見られないので、関数の単体の試験（許可の外・POST・過去判定・TTL）を `scripts/maintenance/verify-*.js` に置く。本番の HIT 率は配備の後に Vercel の観測で見る
- 判定（配備の1週間後）: Supabase の venue_motor_stats と motor 由来の race_entries の件数が、PV あたりで下がったか（窓口の query_logs）。下がらなければ次の領域へ進めず原因を見る
- 次の順（案）: race（prefetch の11本・6艇の期別成績）→ racer（選手ページ）→ venue → meet。prediction は既に `/api/predictions` で CDN 済み

## 5. 壊れ方と守り

### 5.1 新しさ
- 生の値（展示・結果・オッズ）は最大 s-maxage＋swr＝60秒遅れる。オッズは既に `/api/odds/live`（s-maxage=30）で同じ遅れを許している
- 結果の確定の直後に「結果待ち」が最大60秒残る。今も同じブラウザの30分キャッシュは「結果待ちのあいだは保存しない」等で避けている（`meetQueries.js:175` の注記）。中継でも 0件・null の応答を短い TTL（s-maxage=15）にする案を段1で入れる（目安、根拠なし）

### 5.2 共有のキャッシュになることの危うさ
- 応答に利用者ごとの中身は無い（匿名キーだけ、Cookie なし）。ログインの機能が来たら、その表は許可の一覧に入れない
- クエリ文字列を変えれば CDN を外せる（今の Supabase 直と同じで、悪くはならない）。`/api/races/today` のような strictQuery は PostgREST の自由な問いには使えない

### 5.3 中継が落ちたとき
- `stale-if-error=3600` で CDN の前回の値を返す
- Edge 関数が 5xx を続けるときは、画面の client を直へ戻す（4.2 の1行・環境変数）。即時に戻すには、`supabaseCached` が 5xx・ネットワークの失敗のとき1回だけ直の `supabase` で取り直す形にする（段1で決める。直への戻りが多いと Supabase の本数が戻るので、戻った回数をログに出す）

### 5.4 middleware と関門
- `middleware.js` の matcher は `/api/:path*` で、CDN の HIT でも middleware は毎回動く（Routing Middleware は Vercel Functions に数えられる、公式の料金ページ）。費用は $0.60/1M＋CPU の数ミリ秒（目安）
- 関門（ADR-0103）は中継にも掛ける（同じサイトのブラウザだけ）。外から中継を使って Supabase を叩く口を新しく開けないため。matcher から外して middleware の費用を消す案は、関門を外すことになるので採らない（審査で再確認）

### 5.5 CDN の地域
- Vercel の CDN のキャッシュは地域ごと。日本の人（hnd1 付近）と米国のボットは別に取り直す。Supabase の本数は地域の数だけ増える（2〜3倍、目安）

## 6. SEO・ボット向け HTML との関係

- ボット向け HTML（`/api/bot-page/*`）と生の HTML の head（ADR-0114）は `/api/predictions`・`/api/races/today` を材料にしており、この設計は変えない
- Googlebot は JS を描画し、描画のときの取得は同じサイトの fetch。中継も同じ関門の判定を通る（今の `/api/predictions` と同じ）。描画の遅れは HIT なら今より短くなる見込み（Supabase のシドニーまでの往復が消える。未計測）
- JS を動かすボット（GTT 等）の取得は CDN の HIT になり Supabase に届かなくなるが、Vercel の要求には数える。止めるのは D（Firewall）

## 7. 出典

- Vercel 料金（2026-12-02 読む）: https://vercel.com/pricing （CDN Requests 10M 込み・$2/1M、Fast Data Transfer 1TB 込み・$0.15/GB〜、Function Invocations $0.60/1M、「キャッシュされた関数の応答は実行されないので invocation と GB-hr は発生しない、全ての要求は CDN Requests に数える」）、https://vercel.com/docs/functions/usage-and-pricing （Tokyo の Active CPU $0.202/時）
- Vercel の外部 rewrite のキャッシュ: https://vercel.com/docs/routing/rewrites
- Supabase（2026-12-02 読む）: https://supabase.com/docs/guides/platform/manage-your-usage/egress （Pro の egress 250GB・$0.09/GB、cached egress 250GB・$0.03/GB）、https://supabase.com/docs/guides/platform/manage-your-usage/logs-ingest （Pro 20GB・$0.50/GB、2027年の初めまで猶予）
- 本番の件数: 窓口の query_logs（2026-12-02、2.1）。ボットの経緯は共有メモ `supabase-log-ingestion-2026-12-02.md`（リポジトリの外）

## 8. 未確認・決めていない事

1. 1ページの本数の実数（2.2 は見積もり。依頼の「約16件」と食い違う）→ 段0
2. Supabase のログ1行の大きさ（費用の比べの前提）→ 窓口の Usage の画面と件数から割る
3. Vercel の CDN が Authorization 付きの要求をキャッシュするか → 送らない形にしたので設計は依らない
4. 本番の RPC が STABLE か（`pg_proc.provolatile`）→ 窓口の読み取りで確かめる
5. 本当の HIT 率（上限は 76〜90%、TTL と地域で下がる）→ 段1の配備の後
6. URL の長さ: モーター集計は race_id を500件まで `.in` で並べる（約9KB）。Vercel の URL の上限は確かめていない → 段1の試験で、上限を超えるなら束の大きさを下げる
7. D（Firewall）をするか・どの ASN か → オーナー
