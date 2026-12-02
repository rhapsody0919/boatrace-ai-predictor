# 画面のデータ取得を CDN でキャッシュする設計（アクセスに比例しない Supabase）

状態: 設計（未承認）。2026-12-02。実装は承認の後。この PR は docs だけで、コード・`vercel.json`・DB は変えない。
依頼: オーナー 2026-12-02「データのキャッシュの設計は、作業として立ててよい」（窓口経由）。
審査: system-architect・seo-marketer（2026-12-02）。指摘は本文に入れた（9 に対応の表）。
関係: [ADR-0066](../../adr/0066-scraping-execution-consolidation-to-vercel.md)・[ADR-0089](../../adr/0089-bot-html-for-daily-pages.md)・[ADR-0103](../../adr/0103-api-same-site-only.md)・[ADR-0114](../../adr/0114-per-page-head-in-raw-html.md)・[cache-strategy.md](../../reference/cache-strategy.md)・[public-api-lockdown](../public-api-lockdown/plan.md)。

## 0. 目的と結論

> **段0の計測の後の改め（2026-12-02 夕、窓口の query_logs と Usage）**
> - Supabase のログ1行は 約3.5〜4KB（11/30 の Log Ingestion 約6.7GB ÷ edge_logs 1,727,906件。Usage の棒の読み取りで誤差あり、推測）。3.1 の分かれ目（h=1 でも 5.2KB）より小さい。**A1 だけを入れるとお金は増える側**（h=0.9 で、画面の要求 100万本あたり 約+$0.9。Vercel の込みの量の残りが大きければ0）
> - referer の無い2/3（11/28 の 259,511件）は、ほぼ全部が自分のバッチと関数の service_role（node 156,199・Vercel の関数 92,917・その他 5,458）。匿名キーの直叩き・ブラウザ型は 約5,000件。**普通の日は、自分のバッチと関数が画面より多くのログを作っている**（全件の 約41%、画面は 33%）
> - anon が実行できる関数は12本で全部 STABLE（GET で中継に載せられる）
> - Vercel の請求（11/1〜12/1、窓口）: CDN Requests・Fast Data Transfer は追加の課金0で、11月半ばから「Flat Rate CDN 10M」の定額（月 約$20 の見込み）の内。Fast Origin Transfer は月 約$7.6（中継の MISS も関数と CDN の間でこれに乗る）。10M に対する今の本数は請求の道具から出せず、オーナーが Usage の画面で見る。**残りが画面の要求の月の本数（11/28 で 約20万本/日 ≈ 600万本/月）を吸えるなら、A1 のお金の増分は0**
> - Vercel の Usage（オーナーの画面、11/14ごろ〜12/2 の約19日）: CDN Requests 1.67M（定額の内）→ 月 約2.7M、10M の枠の残り 約7.3M。Fast Data Transfer 279GB（込みの内）。Function Invocations 1.73M $1.04、Observability Events 7.93M $7.52（約$0.95/100万件）
> - **A1 の決め方（この数字での結論）**: 画面の Supabase 直を全部載せても 約8.7M/月で枠の内（ボットの日の増え方では超えうる）。ただし中継の要求は HIT でも middleware が動き、Function Invocations（$0.60/100万）と、関門が1要求1行書くログの Observability Events（約$0.95/100万）が乗る。全部（約600万本/月）なら 約$9〜10/月（目安）で、2027年からの Supabase のログの課金の減り（約23GB×h×$0.5 ≈ 約$10/月、20GB の込みの量を超えた分だけ）とほぼ同じ。**お金はほぼ差し引き0、得は Supabase の負荷が PV に比例しないこと**
> - よって段1・段2（日次・不変の表、画面の要求の 約22%＝約130万本/月）は進めてよい（枠に余裕があり、ヒット率が高い）。全部の表へ広げる（段4）のは、ボットの日の CDN の本数と Observability の費用を段2の後に見てから。中継のパスで関門のログを間引けるか（ADR-0103 の観測の目的と両立するか）は段1の PR で決める
> - 改めた順: (1) D Firewall（ボット）(2) 自分のバッチ・関数の本数を減らす（この設計の外、別の作業）(3) B1 で1ページの本数を減らす (4) A1 は Vercel の今の CDN Requests（段0③）が込みの 10M に余裕があるとき、または DB の負荷が問題になったときに入れる。A1 の設計（4.）はそのまま残す

- 目的: PV を月100万に増やしても、Supabase への問い合わせ（転送量・ログの取り込み・DB の負荷）が PV に比例して増えない形にする。JS を動かすボットが来ても同じ
- 今の作り: ブラウザが Supabase の `/rest/v1`・`/rpc` を匿名キーで直接呼ぶ。キャッシュは各ブラウザのメモリと localStorage（`src/services/core.js` の `withCache`、30分／過去レース7日）だけで、初めて来たブラウザ（ボットは毎回これ）には効かない
- **推奨（3つを組む）**
  1. **読み取りの中継**（Edge 関数 `/api/sb/*`）を Vercel の CDN の後ろに置き、表ごとの TTL で共有のキャッシュにする（案 A1）。振り分けは `src/services/supabaseClient.js` の1か所で、**表の名前**で決める（Queries のファイルは変えない）
  2. **1ページの本数を減らす**: 重い部品（モーターの機力指数など）を RPC 1本に束ね（案 B1、マイグレーションは案だけ）、その RPC も GET で中継に載せる。CDN も Supabase も「1部品1本」になる
  3. **乱暴なボットは Vercel の Firewall で止める**（案 D、オーナーの設定）。A1 より早く効く
- **最初に移す物: 日次で変わる集計の表**（venue_motor_stats・racer_period_stats・race_series・venues・venue_motor_start_dates・motor_pretest_stats・会場の傾向の表）。URL の種類÷件数が 0.4〜20% と低く（2.1）、TTL を長くでき、表の名前で振り分けるので1か所の変更で全画面に効く
- **正直な限界**
  - CDN は同じ URL の2回目以降にしか効かない。1回ずつ別のページを取るクローラーには効かない（D と B1 が効く）
  - CDN の HIT も Vercel の要求（$2/1M）と middleware（$0.60/1M）に数える。**本数が減らなければ、お金は Supabase 直より高くなりうる**（3.1）。A1 の得は「DB の負荷と Supabase の量が PV に比例しない」こと。お金の得は B1 と組んだときに出る
  - 本番の Supabase の件数のうち referer が boat-ai.jp の物（＝画面）は約1/3（2.1）。残り2/3（CI の e2e の素通し・自分のバッチ等。内訳は段0）にこの設計は効かない

## 1. 今の流れと推奨の流れ

```mermaid
flowchart LR
  subgraph 今
    B1[ブラウザ・ボット] -- "レース詳細 1ページ 約60〜70本（見積もり）" --> S1[(Supabase<br/>PostgREST)]
  end
  subgraph 推奨
    B2[ブラウザ・ボット] --> CL{"supabaseClient.js<br/>表の名前で振り分け"}
    CL -- "許可の表の GET" --> C2[Vercel CDN<br/>表ごとの s-maxage]
    C2 -- "HIT" --> B2
    C2 -- "MISS・期限切れ" --> F2["Edge 関数 /api/sb/*<br/>許可の表・引数・header だけ<br/>匿名キーを付け直す<br/>印 x-client-info"]
    F2 --> S2[(Supabase)]
    CL -- "書き込み・許可の外" --> S2
    FW[Vercel Firewall] -. "乱暴なボットを止める" .-> C2
  end
```

Supabase への本数は「PV × 本数」から「URL の種類 × TTL ごとの取り直し × CDN の地域の数」に変わる。

## 2. 棚卸し

### 2.1 本番の実数（窓口の query_logs、edge_logs、UTC 日）

| | 11/28（普通の日） | 11/30（ボットの日） |
|---|---|---|
| Supabase の全件 | 626,791 | 1,727,906 |
| うち referer が boat-ai.jp（画面） | 205,736（33%） | 604,148（35%） |

referer が boat-ai.jp の行のパス別（URL の種類は path＋クエリで数えた。RPC は POST なので数えられない）:

| パス | 11/28 件数 | 種類÷件数 | 11/30 件数 | 種類÷件数 | 区分（2.3） |
|---|---|---|---|---|---|
| race_entries | 59,437 | 18% | 160,123 | 29% | 当日の出走表 |
| race_results | 28,675 | 20% | 84,312 | 26% | 生の値 |
| venue_motor_stats | 18,582 | 19% | 65,643 | 20% | 日次 |
| racer_period_stats | 15,673 | 10% | 26,467 | 23% | 日次 |
| exhibition_data | 14,557 | 24% | 39,120 | 34% | 生の値 |
| races | 9,006 | 14% | 35,501 | 19% | 当日の出走表 |
| race_start_timings | 7,149 | 27% | 24,340 | 35% | 生の値 |
| race_series | 4,425 | 6% | 14,513 | 5% | 日次 |
| venues | 4,040 | 0.4% | 15,670 | 0.1% | 不変 |
| venue_motor_start_dates | — | — | 12,181 | 0.2% | 不変 |
| motor_pretest_stats | 3,234 | 6% | 10,645 | 5% | 日次 |

- 1日の中で同じ URL が繰り返される割合（1−種類÷件数）が **CDN のヒット率の上限の目安**。実際は TTL・地域ごとのキャッシュ・ページ送りのずれで下がる（未計測）
- 最初に移す日次・不変の表（上の表の「日次」「不変」の行）は、11/28 で 約46,000件（画面の 22%）、11/30 で 約145,000件（24%）
- 応答のバイト数は chunked で記録が無い（未計測）

### 2.2 画面ごと（初期表示、キャッシュの無いブラウザ）

本数はコードを辿った見積もり（2026-12-02）。依頼の前提の「1ページ約16件」と食い違うので、段0で手元の通信を数えて決める。

| 画面 | Supabase 直 | /api（CDN 済み） | 重い所 |
|---|---|---|---|
| レース詳細 `/race/:id`（当日・締切前） | 約62〜72本 | 3本 | モーター集計 約22〜30本（`motorQueries3.js:143`）、`prefetchRaceAnalysisData` が既定のタブに関係なく11の取得を始める（`useRaceAnalysisData.js:81`）、6艇の期別成績×6（`racerQueries.js:266`） |
| レース詳細のタブ | 直前 約30本、モータ 約40〜80本、今節 約8本 | オッズ | モータのタブの使用履歴×6 |
| 選手 `/racer/:id` | 約30〜45本 | — | 成績表・会場別のページ送り |
| 会場 `/venue/:code`（当日） | 約6本＋スクロールで約20本 | 3本 | 今節のモーター（`motorQueries9.js:68`） |
| トップ `/`・`/today`・`/races`・`/accuracy` | 0〜2本 | 0〜1本 | 既に日次の表と CDN の API |

- モーターの機力指数（`getMotorPowerIndex`）は race_id を「表示のレースより前」で絞った並び（最大500件）を URL に入れる（`motorQueries.js:143-163`・`motorQueries2.js:105-135`、BOA-557）。**URL がレースごとに違い、共有のキャッシュがほぼ当たらない**。中継に載せる前に B1（RPC 1本）か「会場・モーター・期間で取ってから手元で絞る」形に直す

### 2.3 データが変わる頻度と TTL

| 区分 | 表 | 変わる時（取り込みの cron） | TTL（案） |
|---|---|---|---|
| 生の値 | exhibition_data・race_original_exhibition*・race_results・race_start_timings・race_odds・race_odds_final・race_pit_* | 毎分（展示は発走33〜7分前、結果は発走+5〜90分） | s-maxage=30, swr=30 |
| 当日の出走表 | races・race_entries・race_conditions・predictions | 朝と発走60分前 | s-maxage=120, swr=60 |
| 日次 | venue_motor_stats・motor_pretest_stats・racer_period_stats・race_series・*_technique_stats・top_start_stats・exhibition_time_top_stats・st_course_baseline・nige_*・racer_series_points | 1日1〜3回 | s-maxage=600, swr=600 |
| 不変に近い | venues・venue_motor_start_dates・racer_profiles・racer_grade_cache | 年〜月 | s-maxage=3600, swr=86400 |
| 過去のレース | URL の race_id が全部、今日（JST）より前 | 翌日の kfile-sync（JST 7:00・12:00）・result-catchup（JST 0:30）の補完、BOA-1719 の取り込み、直しのバッチ | 前日まで s-maxage=3600、2日以上前も上限 21600（目安、根拠なし） |

- 0件・null の応答は s-maxage=15（結果待ちの画面を長く残さない。検索に「結果待ち」が載るのも防ぐ）
- **古さは重なる**: CDN の TTL＋swr の上に、同じブラウザの `withCache`（30分）が乗る。日次の表は最大約50分古い（今は最大30分）。表示の意味が変わらない表だけを長くする
- 手で消す: 応答に表の単位の cache tag を付け、取り込みの直しの後は表の単位で消す（Vercel の invalidate by tag）。header の名前と今のプランで使えるかは未確認で、段1で確かめる。使えなければ消し方は上限 21600 秒と配備で空になることだけ

## 3. 案の比較

単価は 2026-12-02 に公式で確かめた値（7）。

| 案 | 中身 | Supabase の本数 | お金 | 新しさ | 作る量（目安） | 壊れ方 | 1回ずつ取るボット |
|---|---|---|---|---|---|---|---|
| **A1 読み取りの中継**（推奨の柱） | Edge 関数 `/api/sb/*` が許可の表の GET を中継し、表ごとの s-maxage を付ける。画面は client の1か所で表の名前で振り分け | URL の種類×取り直し（PV に比例しない） | HIT も CDN の要求 $2/1M＋middleware $0.60/1M。本数が同じなら Supabase 直より高くなりうる | TTL の分だけ遅れる | 4 PR（8.） | 中継が落ちると移した表が全部落ちる → 5.3 | 効かない |
| **B1 RPC で束ねる**（推奨、A1 と組む） | 重い部品（機力指数など）を RPC 1本に。STABLE にして GET で中継に載せる | 1部品1本 | CDN の要求も1部品1本。お金の得はここから出る | A1 と同じ | 部品ごとにマイグレーション（作り手は `db-draft.md` の案だけ、適用はオーナー） | RPC の誤りは本番 DB で直す | 本数は減る |
| D Vercel の Firewall（推奨、並行） | 乱暴なボット（11/30 の GTT の ASN・UA）を challenge か deny | ボットの分が0 | 設定だけ | — | オーナーの設定 | 人・検索ボットを巻き込む → 6 | **効く** |
| A2 束ねる API | 部品ごとの関数が中で既存の問い合わせを回し、1つの JSON を返す | 部品×TTL | CDN の要求は1部品1本 | 同上 | 大きい。`src/services` は Vite の `import.meta.env` と単一の client に依り、api から呼べない（AGENTS.md）。client を引数で渡す形に作り直す | 部品ごとに 503 | 1回目の Supabase は今と同じ |
| A3 vercel.json の外部 rewrite のキャッシュ | 関数なしで `/sb/*` を Supabase へ rewrite し `CDN-Cache-Control` を付ける | A1 と同じ | 関数の費用なし | パスの形でしか TTL を分けられず、過去の判定ができない | `vercel.json`（作り手は変えられない、AGENTS.md 安全の4） | 表・引数・header の制限ができない | 効かない |
| B2 Supabase の応答のキャッシュ | — | — | — | — | 公式の料金・機能のページで見つからない（cached egress は Storage の Smart CDN だけ）。不採用 | — | — |
| C 定時に JSON を書き出す | Vercel Cron（ADR-0066 の共通ラッパ）が過去レースの束・当日の一覧を JSON にして Vercel Blob か Supabase Storage（Smart CDN、cached egress $0.03/GB）へ | 定時の回数だけ | 見られないレースの分も払う | cron の間隔。分単位の値に向かない | 大きい（ジョブ・保存先・書き込みの鍵） | 書き出しが止まると古いまま | **効く**（過去レース） |

### 3.1 お金の比べ（1M 本あたり、目安）

| | Supabase 直 | 中継の HIT | 中継の MISS |
|---|---|---|---|
| 要求 | 課金なし | CDN $2/1M（10M/月まで込み。HTML・JS・/api と分け合う）＋middleware $0.60/1M＋CPU | 左＋関数 $0.60/1M＋CPU＋Supabase 直と同じ |
| ログの取り込み | 1行の大きさ×$0.50/GB（20GB/月まで込み、2027年の初めから課金） | 0 | 1行 |
| 転送量 | $0.09/GB（250GB 込み） | Vercel $0.15/GB〜（1TB 込み、分け合う） | 両方 |

- 分かれ目: 1M 本あたり A1 が足す額は 2.6＋0.6×(1−h) ドル（h は HIT 率。MISS は関数の分が乗る）、減らせるのは HIT の分のログ 0.5×h×s ドル（s はログ1行の KB）。**s > (2.6＋0.6(1−h)) ÷ (0.5h) のときだけ A1 が安い**。h=1 で 5.2KB、h=0.8 で 約6.8KB、h=0.5 で 約12.8KB（目安。s は未計測。転送の単価の差 Vercel $0.15/GB・Supabase $0.09/GB を入れると分かれ目はさらに上がる。込みの量の残りでも変わる）
- だから A1 だけを入れても請求は下がらないことがある。A1 の確かな得は (1) DB の CPU・IO が PV に比例しない (2) Supabase の込みの量を超えたときの上振れが止まる (3) B1 と組むと要求の本数そのものが減る
- 判定は Supabase・Vercel の両方の請求の差で行う（片方だけで判定しない）

## 4. 推奨の設計

### 4.1 中継の関数 `api/sb/[...path].js`（Edge）

- GET・HEAD だけ。他は 405。パスは `rest/v1/<表>` と `rest/v1/rpc/<関数>` だけ
- **許可の一覧**（`api/_lib/sbRelayPolicy.js`、TTL の表と同じ1か所）: 表・RPC の名前と、受けるクエリの引数の名前（`select`・`order`・`limit`・`offset` と列の絞り）。`select` の埋め込み（`other(*)`）は許可の表の間だけ。外れたら 400・no-store
- **header**: 受けるのは Accept（`application/json` と `.single()` の `application/vnd.pgrst.object+json`）と Prefer（`count=exact` 等）だけ。CDN のキーは URL だけなので、画面の fetch が Accept・Prefer をクエリ（`__a`・`__p`）へ移し、関数が header に戻す（同じ URL に形の違う応答が混ざらない。Vary に頼らない）。HEAD（`head: true`）も別のクエリの印で分ける
- **鍵**: 関数が匿名キーを付け直す（`SUPABASE_ANON_KEY`。サービスキーは使わない）。画面の `apikey`・`Authorization` は送らない
- **返す header は許可の一覧だけ**: content-type・content-range・cache-control・Vercel-Cache-Tag。Edge の fetch が gzip を解くので content-encoding・content-length は返さない。set-cookie は返さない
- 成功: `Cache-Control: public, max-age=0, s-maxage=<表>, stale-while-revalidate=<表>, stale-if-error=3600`、`X-Robots-Tag: noindex`。4xx・5xx は no-store
- Supabase へは `x-client-info: boatai-sb-relay` を付けて送る（Supabase から見て referer が無く送り元は Vercel の IP になるので、件数はこの印で数える）
- 失敗をデータなしにしない（AGENTS.md）: Supabase の 5xx・タイムアウトはそのまま 5xx

### 4.2 画面の側（`src/services/supabaseClient.js` だけ）

- 中継用の client を同じファイルで作る（`verify-query-errors.js:75` は `createClient(` をこのファイルの外で禁じている）。`auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }`、鍵はダミー（空文字は supabase-js が拒む）、`global.fetch` で鍵の header を外し Accept・Prefer をクエリへ移す
- 今の `supabase.from(table)` を「許可の表なら中継、それ以外は直」に振り分ける。書き込み（insert・upsert 等）は表に依らず直。Queries のファイルは変えない。移す表は一覧に1行足すだけ、戻すのも1行
- 中継が 5xx・ネットワークの失敗・**403（関門）**・**中継が自分で拒んだ応答**（許可の引数の漏れ・URL の長さ・埋め込みの制限。中継は `x-sb-relay-reject` の印を付ける）を返したときは、1回だけ直で取り直し、戻った回数を `console.warn` と計測に出す（戻りが多いと Supabase の本数が二重になる）。PostgREST 自身の 400 は取り直さない。段2の verify で、許可の表を読む `src/` の全ての呼び出しの引数名・埋め込み・URL の長さも照らす
- `from()` の包みで select だけを中継の builder に、insert・upsert・update・delete を直の builder に回す。RPC は包みが許可の関数にだけ `get: true` を付ける（Queries を変えない）
- 中継は `__a`・`__p`・`__h` を必ず消してから PostgREST へ送り、header に戻す（残すと列の絞りとして 400）
- localStorage の `withCache` はそのまま
- 全体を直へ戻す環境変数 `VITE_DATA_CACHE=off`（配備が要る。即時の戻しは上の取り直し）

### 4.3 RPC を GET にする

- PostgREST は STABLE・IMMUTABLE の関数を GET で呼べる。レース詳細の RPC は定義が STABLE（`docs/db-migration/` で確認。本番の `pg_proc.provolatile` は未確認）
- `.rpc(name, args, { get: true })` は配列を `{a,b}` にし、物（jsonb）は文字列化できない（postgrest-js 2.89）。jsonb の引数の RPC は GET に載せない。配列は並びを決めて渡す

### 4.4 最初に移す物と段

| 段 | 中身 | 確かめ |
|---|---|---|
| 段0' ADR | 新しい ADR（画面の読み取りを中継に寄せる・ADR-0103 決定5の前提を改める）を段1より前に出す（実装が決定を先取りしない） | オーナーの承認 |
| 段0 計測（窓口・手元） | ① 1ページの本数（手元の dev と録画で数える。未）② Supabase のログ1行の大きさ（済: 約3.5〜4KB）③ referer の無い2/3の内訳（済: ほぼ自分の service_role）④ Vercel の今月の CDN Requests と転送量（未）⑤ `pg_proc.provolatile`（済: anon の12本は全部 STABLE）⑥ 関門の observe のログの reason 別の件数（未） | 3.1 の分かれ目を実数で書き直す。①〜④で A1 のお金が合わなければ B1 と D を先にする |
| 段1 中継だけ出す（画面は切り替えない） | `api/sb/[...path].js`・`sbRelayPolicy.js`・`verify-sb-relay.js`（許可の外・POST・過去の判定・TTL・header の許可） | 本番で `x-vercel-cache` の MISS→HIT、catch-all の配線、関門の reason（claude/ の枝は Preview を作らないので本番で見る） |
| 段2 日次・不変の表を切り替え | supabaseClient.js の振り分け＋`vite.config.js` の proxy に `sb` を足す（dev で SPA の HTML が返るのを防ぐ） | 段1が本番に出た後に出す（CI の e2e は `/api/sb` を本番へ素通しで送るので、ADR-0106 の定時の配備を待たないと赤）。録画（`*.supabase.co/rest/v1/`）と URL が変わるので、同じ PR か直後に撮り直し |
| 段3 B1 の1本目 | 機力指数を RPC 1本に（`db-draft.md` の案→オーナーの db-apply→画面の切り替え） | レース詳細の本数が 約22〜30本減るか |
| 段4 以降 | 当日の出走表・生の値の表を短い TTL で。ページ送り（`.range()`）を使う当日の表は、ページごとにキャッシュの時刻がずれて重なり・抜けが出うるので、送りの無い取り方に直してから | 表ごとに |

- 段2の判定（配備の1週間後）: 移した表の Supabase の件数が、PV あたりで下がったか（印と referer で数える）。中継の HIT 率と CDN Requests（Vercel の観測）。両方の請求の差
- 進めない条件: 下がらない、または請求の合計が増えたら、次の段へ進まず原因を見る

## 5. 壊れ方と守り

### 5.1 新しさ
- 生の値は最大60秒遅れる（オッズは既に `/api/odds/live` の s-maxage=30 で同じ遅れ）。段4まで移さない
- 過去レースの補完は 2.3 の上限（21600）と cache tag で消す

### 5.2 共有のキャッシュ
- 応答に利用者ごとの中身は無い（匿名キー、Cookie なし）。ログインの機能が来たら、その表は許可に入れない
- クエリを変えれば CDN を外せる（今の Supabase 直と同じ）。許可の引数で幅を狭める

### 5.3 中継が落ちたとき
- `stale-if-error=3600` で CDN の前回の値
- 画面は直で1回取り直す（4.2）。続くなら許可の一覧から表を外す（1行・配備）

### 5.4 middleware・関門・回数の上限
- matcher が `/api/:path*` なので、HIT でも middleware が毎回動く（公式の料金ページの記載。本番の実測は lockdown plan §6 の確認3が未了）。関門（ADR-0103）を中継にも掛けるため、matcher から外さない
- **関門の enforce の前に中継を出し、確かめる**: 中継に検索ボットの要求が来て `search_bot` で通る・`would_deny` が0に近い（段0⑥と段1）。enforce を入れる日は SEO の確かめ（6）をやり直す
- ADR-0103 決定5の IP ごとの回数の上限は「1人あたりの /api の要求数」から決める。中継でレース詳細の /api は3本から最大約60本に増えるので、上限は段2の後の実測で決め直す。検索ボットは上限の外

### 5.5 CDN の地域
- キャッシュは地域ごと（ADR-0089 と同じ）。日本の人と米国のボットは別に取り直す（地域の数だけ Supabase の本数が増える）

## 6. SEO・ボット

- ボット向け HTML（`/api/bot-page/*`、関門の外）と生の HTML の head（ADR-0114）は変えない。AI・SNS のボットは JS を動かさず中継を叩かない
- Googlebot の描画（WRS）の取得は中継を通る。今は Supabase 直で関門の外なので、**描画が関門に掛かるのは初めて**。enforce で 403 になると画面が失敗の中身で揃い、canonical の集中の被害（`docs/knowledge/seo.md` の 2026-10-03、PR #2049）と同じ型になりうる → 5.4 の順序と 4.2 の 403 での取り直しで防ぐ
- bingbot は検証済みの許可（`apiGate.js:36`）に入っていない。ボット向け HTML の対象外（翻訳・過去日のレース詳細）を描画するなら enforce で落ちうる → 段0で Bing Webmaster の URL 検査で確かめ、決まるまで enforce の前提に入れない
- `public/robots.txt` は `/api/` を塞いでいない（塞ぐと描画が壊れる）。中継の応答は `X-Robots-Tag: noindex`
- 描画の時間は HIT でも middleware が動くので、短くなるかは段1で Playwright で直と比べる（未計測）
- 配備の後に見る物: GSC の URL 検査（ライブテスト）でレース詳細・選手・会場の代表を数本（`/api/sb/` が取得済みか、描画後の HTML に表が入るか、googleCanonical が自分の URL か）／インデックス登録の「クロール済み・未登録」「重複」が前後で増えないか／クロール統計の 403・5xx・応答時間
- Firewall（D）: Google（AS15169）・Microsoft（AS8075）を ASN の deny に巻き込まない。検索ボットの bypass を先、ASN の deny を後に置き、最初はログだけの動きで検索ボットの UA が混ざらないことを見てから deny。UA だけで許可しない

## 7. 出典

- Vercel 料金（2026-12-02 読む）: https://vercel.com/pricing （CDN Requests 10M 込み・$2/1M、Fast Data Transfer 1TB 込み・$0.15/GB〜、Function Invocations $0.60/1M、キャッシュされた関数の応答は実行されず invocation に数えない・全ての要求は CDN Requests に数える、Routing Middleware は Functions に数える）、https://vercel.com/docs/functions/usage-and-pricing 、外部 rewrite のキャッシュ https://vercel.com/docs/routing/rewrites
- Supabase（2026-12-02 読む）: https://supabase.com/docs/guides/platform/manage-your-usage/egress （Pro 250GB・$0.09/GB、cached 250GB・$0.03/GB）、https://supabase.com/docs/guides/platform/manage-your-usage/logs-ingest （Pro 20GB・$0.50/GB、2027年の初めまで猶予）
- 本番の件数: 窓口の query_logs（2026-12-02）。ボットの経緯は共有メモ `supabase-log-ingestion-2026-12-02.md`（リポジトリの外）
- supabase-js・postgrest-js 2.89 の振る舞い: `node_modules/@supabase/*/dist/index.mjs`（system-architect の審査で確認）

## 8. PR の分け方（AGENTS.md の300行5ファイル、src と docs を混ぜない）

0. docs（段1より前）: 新しい ADR（画面の読み取りを中継に寄せる。ADR-0103 決定5の前提を改める。番号は PR のときの最大＋1）と `cache-strategy.md`。`verify-cache-config.js` は関数を名指しで見るので、中継の TTL の表の検査を段1の verify に入れる
1. 段1: `api/sb/[...path].js`・`api/_lib/sbRelayPolicy.js`・`scripts/maintenance/verify-sb-relay.js`（`vercel.json` は変えない）
2. 段2: `src/services/supabaseClient.js`・`vite.config.js`
3. 録画の撮り直し

## 9. 審査の指摘と対応（2026-12-02）

| 指摘 | 重さ | 対応 |
|---|---|---|
| 関門の enforce で描画の取得が全部 403 になりうる（seo） | P0 | 5.4 の順序、4.2 の 403 での取り直し、6 の確かめ |
| お金の比べが逆向きになりうる（architect） | P1 | 3.1 を書き直し、0 の限界、段0②④ |
| 画面は全件の約1/3（architect） | P1 | 0・2.1 に明記、段0③ |
| motor の機力指数は URL がレースごとに違う（architect） | P1 | 最初の領域を日次の表に変え、機力指数は B1（段3） |
| dev の proxy・録画の URL（architect） | P1 | 段2と PR 3 |
| Accept・Prefer・HEAD で応答が変わる／header の素通し（architect） | P1 | 4.1 |
| HIT でも middleware、描画の時間は未計測（seo） | P1 | 5.4・6 |
| bingbot が許可に無い（seo） | P1 | 6、段0 |
| 回数の上限の前提・過去の補完・判定の測り方・キャッシュ外し・ページ送り・古さの重なり・2つ目の client・RPC の GET（architect） | P2〜P3 | 5.4・2.3・4.1・4.4 段4・4.2・4.3 |
| 新しい ADR が要る（architect） | — | 8 の0（段1より前） |
| 再審査: 分かれ目は HIT 率込みの式に／中継自身の拒否を取り直さない（architect） | P1 | 3.1 の式、4.2 の印 `x-sb-relay-reject` |

## 10. 未確認・決めていない事

1. 1ページの本数の実数（依頼の「約16件」と見積もりの約60〜70本が食い違う）→ 段0①
2. ~~Supabase のログ1行の大きさ~~ → 約3.5〜4KB（段0②、Usage の棒の読みで誤差あり）
3. ~~referer の無い2/3の内訳~~ → ほぼ自分のバッチと関数の service_role（段0③）
4. ~~本番の RPC が STABLE か~~ → anon の12本は全部 STABLE（段0⑤）
8. ~~Vercel の CDN Requests の今の使用~~ → 約19日で 1.67M（月 約2.7M、枠 10M）。期の区切りは未確認
5. 本当の HIT 率（上限は日次の表で 80〜99.6%）→ 段2の後
6. Googlebot の WRS の取得に Sec-Fetch-Site が付くか（付かなくても IP の確かめで通る前提）、bingbot が描画するか → 段0・段1
7. D（Firewall）をするか・どの ASN か・A1 より先にするか → オーナー
