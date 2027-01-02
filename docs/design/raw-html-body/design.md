# 生の HTML に今日の AI予想の本文と内部リンクを入れる（トップ・/today・/venue/{1〜24}）

状態: **承認済み（2026-12-21、オーナー）**。0章の2 は「生の HTML に本文を入れる設計の前提は推奨通りで良い」（条件つき、下の0章）、0章の1・3・4 は「3点とも承認」（取りまとめの決定の記録 D74・D75）。実装は段1から（§12.6）。本文の差し込みは 2027-01-04 の SEO の読みの後、会場 → /today → トップ。title・meta は変えない。vercel.json は作り手が変えない。§12 が §3 の選択A/B・§4.1・§6・§8 の出す順に優先する
根拠の記録（非公開）: `~/.config/ryujin/private/seo/serp/ai-words-competitor-structure-2026-12-20.md`。数字はここに写さない。
つなぎ: `docs/design/today-yesterday-answers/design.md`（/today の最上部の「昨日の答え合わせ」。生の本文にも同じ文字を出す）。

## 0. オーナーの承認（2026-12-21 改訂、審査の後、4点。2026-12-21 に4点とも承認）

承認の記録: 2 は 12/21 18:0x「生の HTML に本文を入れる設計の前提は推奨通りで良い」。推奨は §12.5 の「オーナーが3つの規則を外すか改める（作り手は vercel.json の規則を変えない）」で、外す前に (i) 215761fe6 の理由を引く (ii) `PAGE_HTML_KINDS` が切のとき静的な index.html が CDN に残っても害が無いかを確かめる、が条件。外すのは段4。1・3・4 は 12/21 18時台「3点とも承認」（モックは見ずに承認）。誰が vercel.json を変えるかは段4 までにオーナーが決める

1. **中身**（§12.1）: /today の今日の AI予想は全レースを DOM に作り、4件目からと締切後は見た目だけ畳む（H5）。生の本文も同じ全件。会場はそのまま、トップは全件を置かず会場ごとの件数とリンク。Googlebot と人に同じ物を出す（§5 の決め直し）
2. **vercel.json の改め**（§12.5、オーナーの手）: 人の HTML の no-store の3つの規則（`/`・`/today`・`/venue/(1〜24)`）を外すか改める。これが無いと CDN に置けず、この形は成り立たない。先に 2026-02-07 の no-store の理由を引く
3. **配り方**（§12.2）: 関数で組み CDN に置き、5分ごとの cron が入力の指紋を比べて変われば消す。一覧は朝の値のまま。失敗は 200＋今の SPA
4. **出す日**: 会場 → /today → トップ（2027-01-04 の SEO の読みの後、は D83 で前倒し、§12.9）。事前の確かめ（§12.6）は Preview か本番でオーナーが行う

旧の4点（2026-12-20）は下に残す。

<details><summary>旧 §0（2026-12-20）</summary>


1. **載せる中身**（§3）。モックは `mock/raw-bodies.html`。**画面の初期表示の部分集合に限る**ので、トップ・/today の AI の見込みは画面と同じ「締切前の3件」まで（§3 の選択A・B）
2. **決め直し**（§5）: #5245「ボット向け HTML には載せない」と 12/19「生の HTML の要約は未承認」を、**AI の UA・bingbot 等（今の bot-page の対象）を除く全 UA に同じ本文**を出す形に限って改める
3. **h1 の扱い**（§3）: 生の h1 は画面の h1 と同じ文にする。SEO 上の h1 に変えるなら画面の h1 の変更（別の票）
4. **出す日**: 推奨は 2027-01-04 の SEO の読みの後（§8）

</details>

## 1. 目的・最短か・同じ原因

- 目的: 生の HTML（JS の前）で、龍神は本文30字・リンク0・h1 無し。AI予想の語の上位10サイトは本文 532〜5,365字・リンク 4〜70本（マーケの観測、1日1回・1地点、2026-12-20）。描画を待てない・失敗する取得器にも中身とリンクを渡す。**効く保証は無い**（11/10 より前も同じ作りで5位台。11月の順位低下の原因とは言えない）
- **字数・リンク数は競合の桁に届かない**: 部分集合を守ると、トップの AI の見込みは3件。本文は開催場の一覧＋3件＋リンクで、**数百字・約30本**の見込み（未検証）。届かせるには画面の既定を増やす別の票（選択B）が要る
- 言われた案が最短か: ADR-0114 の経路（外枠＋JSON、失敗は素通り）の再利用で SSR より桁違いに小さい。最短。ただし人のトップの TTFB に効く（§6）
- 同じ原因で直すべき物: `/ai-prediction` の生の title（§2）、bot-page と本文の二重の実装（§4.5）

## 2. /ai-prediction の生の title がトップと同じ件（照合）

事実（2026-12-20 20:00 頃、本番を `curl` 読み取りだけ。人の UA と Googlebot の UA を各1回）: `/ai-prediction` の生の title はトップと同じで `data-page-head` 無し（両 UA）。`/venue/1` は title・canonical・`data-page-head` あり。

- コード: `middleware.js` は `/ai-prediction` を matcher に持ち、`pageHeadRoute` が `aiPrediction` を返し、head も作る（#4902）。**差し込むのは `PAGE_HEAD_KINDS` に `aiPrediction` があるときだけ**（`api/_lib/pageHeadMiddleware.js:145`）。ADR-0114 の 2026-12-14 追記も「足すまで切れている。足すのはオーナー」と書く
- 結論: **意図した保留（オーナーの操作待ち）で、バグではない**可能性が高い。ほかの原因（外枠の取得失敗・description か canonical が既にある素通り）は否定していない。値は読んでいない（未検証）。区別は `verify-page-head-ai-prediction.js` と、素通りのログの1行で足りる（オーナーの値の確認）
- 食い違い: `middleware.js` の注釈 5 は入切の条件を落として読める。注釈の直しは本設計の範囲外（持ち主＝窓口へ）。matcher に `"/ai-prediction"` が2回ある（:60・:87、害は無い）
- 「title・meta は変えない」との関係: `aiPrediction` を足すと /ai-prediction の title が変わる。トップとの食い合いの解消には早い方が有利だが、トップの測りの足場を乱す。**同じ週に出さない**。時期はオーナーの判断

## 3. 出す中身（承認を求める物）

画面の**初期の DOM にある文・リンクだけ**を、同じ文言で出す（ADR-0089 決定3）。選手名・オッズ・払戻・着順の表は出さない（決定7）。

**改め（オーナー 2027-01-02、`docs/adr/0126-venue-ssr.md`）**: 会場ページ（`/venue/{1〜24}`）は、選手名・着順・払戻を入れてよく、生の HTML は会場の画面が最初に描く物（勝率・モーター率・日目、欠場・中止の理由を含む）を出す。この節の表と §12 の「中止・欠場を出さない」は会場の SSR には掛けない。オッズと、ほかのページは上のまま。

| 部品 | トップ `/` | `/today` | `/venue/{1〜24}` |
|---|---|---|---|
| h1 | **画面の h1 と同じ文**（今は `📅 {日付}`、`VenueGridPage.jsx:264`） | **画面の h1 と同じ**（定数 `H1`、`MorningDataDigest.jsx:136`） | 画面の h1 と同じ |
| 今日の開催場の一覧 | 会場名・節名・グレード・`/venue/N`（画面の一覧と同じ。0件で材料が正常なら「本日開催なし」） | 同じ | 隣の会場への1行 |
| AI の1着の見込み | **締切前の3件**（画面の初期表示。`PICKS_TOP_OPEN=3`、`OuterAlertSection.jsx:296`）。艇番と%は最も高い艇だけ | 同じ3件 | その会場の各R（画面の各レースの枠と同じ。`listPicks` の同じ丸め・同率は小数1桁） |
| 内部リンク | 各レース `/race/{id}?tab=aiPrediction`（画面と同じ）、`/venue/N`、`/today` | 同じ | 各レース、前後の会場、`/today` |
| 断り | **その画面の文**（トップ・/today は `home.disclaimer` と `Disclaimer`、会場は `VenueRacePicks.jsx:18` の `NOTE`）。20歳以上の文を含む | 同じ | 同じ |
| 昨日の答え合わせ | 無し | **最上部に出す**（別設計 `today-yesterday-answers`。承認されたら。材料に `outer_alert_daily` を足す。生の HTML の要約の範囲が広がる） | 無し |

- **選択A（推奨・先に出す）**: 上の表のまま。軽く、画面と食い違わない
- **選択B（別の票・H5）**: トップ・/today の AI の見込みの初期表示を全レースへ増やす（折りたたみの既定を開く等）。生の本文も同じ件数になり競合の桁に近づくが、画面の初期の長さが変わる。本設計の承認の外
- 締切前の3件は時刻で変わる状態（ADR-0089 決定3）。**JSON を作った時点の3件**を出し、画面と最大5分ずれうる（時刻をまたぐと別のレースが並ぶ）。この差を許すかが承認の論点。許さないなら「締切前」でなく「朝の予想の先頭の3レース」に画面も変える（B と同じ別の票）
- 中止・欠場の艇のレース・見込みが無いレースは出さない（`listPicks` と同じ。欠場は `race_start_timings`、中止は `race_results` から）
- 言語版は対象外（ja 専用）

### 3.1 1ページ1意図（食い合いの回避）

| ページ | 狙う意図 | 本文で言うこと |
|---|---|---|
| トップ | ブランドと入口（データ分析・AI予想・無料） | 開催場の一覧・3件・各ページへのリンク |
| /today | 今日のデータの一覧（毎日開く面） | 同じ（昨日の答え合わせを足す） |
| /venue/N | 会場×今日 | その会場の全レース |
| /ai-prediction | AI予想の仕組みと成績 | 既存 |

h1 を画面と同じにすることで、本文が title と別の意図を名乗る（seo-marketer P1-2）を避ける。AI予想の語の h1 を狙うなら画面の h1 を変える別の票。アンカーは「会場＋R＋艇番」を含め、`/race/{id}` のリンクはトップに3本だけ（クロール予算を毎日使わない）

## 4. 組み方

### 4.1 流れ（head と本文を1本にする）

```
UA（AI の UA・bingbot 等は今の bot-page。それ以外の全て）  GET / | /today | /venue/N （?date= 無し）
   ▼
middleware.js（入口だけ）── respondWithPageHead が最後の枝（middleware.js:204）。head と本文を別々の Response にしない
   │ 外枠は1回だけ取る  GET {origin}/index.html
   ├ head（会場のみ）  GET /api/page-head/v1/venue/N        （今のまま）
   └ 本文              GET /api/page-body/v1/{top|today|venue/N}   （JSON。CDN にキャッシュ）
   │ 3つを並べて待つ。それぞれの成否をログの outcome に持つ
   ├ そろった物だけ入れる（本文だけ失敗→head だけ、head だけ失敗→本文だけ）→ 200
   └ 外枠の失敗・`<div id="root"></div>` が1つでない・版や日付の違い・例外 → 素通り（今の外枠）
```

### 4.2 置き場（移せる分け方）

| 層 | 場所 | 中身 |
|---|---|---|
| モデルを組む | `src/pure/rawBody*.js`（新、IO なし） | `buildRawBodyModel`。`listPicks`・開催一覧の整形。**文字は全てモデル（JSON）に入れる**。`getTodayVenuePageMeta` は `src/utils` で i18next の `t` を取るので middleware では呼ばない |
| 材料の取得 | `api/page-body/v1/top.js`・`today.js`・`venue/[code].js`（既存の bot-page・page-head と同じ形） | anon キーで `outer_alert_predictions`・`races`・`race_start_timings`（欠場）・`race_results`（中止）・`/api/races/today` を読み、モデルを返す。`race_start_timings` は1日約1,700行で1000行を越えるので `.range()` の輪。`src/services` は api から import できない（`import.meta.env`）ので、`getAiPicksDay` の読みと同じ形を `api/_lib` に置き、`listPicks` は共有。**書く前に `docs/reference/shared-logic-index.md` を引く** |
| HTML の文字列 | `api/_lib/pageBodyRender.js` | 開催一覧の部分は `api/_lib/botPageRender.js` の `renderTopHtml`・`renderVenueHtml` と**共通の関数**にする（二重の実装を避ける）。**全ての値を `escapeHtml` に通す**（節名・会場名は DB の値）。本文は `<div data-raw-body="…">` に入れ、`#root` の中へ |
| 入口 | `middleware.js` と `api/_lib/pageBodyMiddleware.js` | 外枠の取得・差し込み・素通り・ログ |

- 「そのまま SSR へ」は誤り。**移せるのはモデルを組む関数と JSON の形**。HTML の文字列の描画は SSR では React の部品に替わる。Vercel 固有に増えるのは入口・`PAGE_BODY_KINDS`・`vercel.json` の syd1 の1行・`@vercel/functions`（`waitUntil`・`geolocation`）。AWS では CloudFront Functions から取得できないので Lambda@Edge かオリジン側へ

### 4.3 起動の後の受け渡し

- `createRoot(...).render` は最初の commit で `#root` の中身を空にする（React 19.2.0、`react-dom-client.development.js:13898-13914`）。ハイドレーションではないので二重にも不一致の警告にもならない。人には「本文→読み込み中の枠→データ」の入れ替わりが見える（ちらつき。LCP・CLS への効きは未検証）
- 色は `color-scheme` だけにせず `[data-theme]`（`index.html:10-18` が先に付ける）も見る（OS がライトで本人がダークの人）
- **SSR の出口**: `hydrateRoot` へ替える前に本文の枝を外す（不一致になる）。`main.jsx` が `createRoot` であることを verify で固定する

### 4.4 失敗・0件・日付・鍵

- 取得の失敗は今の外枠のまま（ADR-0114・0069）。**0件の扱いを分ける**: 「本日開催なし」は開催の材料が正常で0件のときだけ。予想の0件は朝（8時ごろ）の前にもあり、そのときは AI の見込みの節だけ出さない（画面の「今日の予想は朝に出ます」に合わせる、`OuterAlertSection.jsx:386`）
- モデルに日付を持たせ、middleware が JST の今日と違えば素通り（JST の0時をまたぐ古い JSON を使わない）
- 鍵は anon キーだけ（`SERVICE_ROLE` の字が `/api/page-body` から import される物に無いことを verify で固定）。引数はパスの形で固定（`top`・`today`・`venue/1〜24`）、外は 404。`internalApiHeaders("page-body")`（ADR-0103）。anon の statement_timeout は3秒

### 4.5 AI の UA・bingbot 等（ADR-0089 の bot-page）

- `resolveSnapshotPath` が先に勝ち、その UA は別文書（bot-page。AI の見込み無し）を受ける。本文の枝は触らない。**「全 UA に同じ」は、この UA 群を除く**と正しく書く
- 本文が出たら、bot-page を本文の差し込みに一本化できる（同じモデル）。この回は入れない。承認の対象外の別の段

## 5. 前の決定とのぶつかり（決め直しが要る）

| 決定 | 内容 | 今回 |
|---|---|---|
| 12/20 #5245 | ボット向け HTML には載せない（オーナー） | ぶつかる。その決定は bot 向けの別の文書の話。全 UA に画面の部分集合を出す案は決め直しが要る |
| 12/19 | 生の HTML の要約は未承認（正確な文面は未確認） | ぶつかる |
| ADR-0089 決定3・7 | 部分集合・生の値は出さない | 守る（§3） |
| ADR-0114 | head だけ。決定1「トップ・/today は入れない」、決定2「本文の出し分けを変えない」 | **別の決定なので、0114 への追記でなく新しい ADR**（番号は PR を作る時点の `origin/master` の最大＋1。今は 0120）。0089・0114 から相互に参照 |
| `seo-architecture-constraints.md` | トップ・/today は JS の後だけ | 承認の後に注記 |

## 6. 人の TTFB（一番の弱点）

- 今のトップは middleware で取得をしない（`targetOf` が null）。足すと最悪で、全ての人のトップが「今＋上限（head と同じ1000ms）」になる。前例: 日本の MISS の約36%が 300ms を越えた（ADR-0114 追記 2026-11-28）。配備ごとに CDN が分かれるか（同 未確認3）も未解決で、1日3回の配備のたびに冷える
- **観測の段を先に置く**: 入切の前に `waitUntil` で JSON を取って ms だけをログに出し、差し込まず待たない。人に害なく分布が取れる。そこで上限を決める（上限は head と同じ枠から始める。短い上限は Googlebot が素通りになる側に倒れるので、ログの後に決める）
- 線（目安・根拠なし）: トップの TTFB の p75 が前後で +100ms を越えたら止める。止め方は §8
- 別案（未検証）: `<div id="root">` までを先に流し、本文を待って残りを流す。Vercel の middleware でストリームを返せるか未確認

## 7. 却下した案

| 案 | 理由 |
|---|---|
| bot-page に AI の見込みを足す | UA の出し分けで全 UA の条件に反し、Google に出ない |
| 関数が HTML を丸ごと返す | ADR-0114 の理由1〜3 |
| `<noscript>` | JS の人・Googlebot（描画）に出ない |
| ビルド時に作る | 日替わり・締切で変わる |
| 本文を隠す | 隠した文は評価されず、スパムの疑い |
| 今すぐ SSR・AWS | 移行は部品化と /my の後。本設計は移せる形にするだけ |

## 8. 出す日・戻し方・測り方

- 推奨: **2027-01-04 の SEO の読みの後**（title・meta を固定したのは、その読みを混ぜないため）。年末年始の開催・検索の季節変動は未統制（1/4 前後の差に混ざる）
- **「会場24ページだけ先に」は推奨しない**: 会場はトップ・/today と狙う語・流入量・内部リンクが違い、対照にならない（会場の本文が `/venue/N`・トップへのリンクを増やし、独立でもない）。対照を作るなら会場24ページを無作為に12:12に分け、事前期間の表示・クリックで釣り合いを確かめる。ただし会場1ページのクリックは少ない見込み（未確認）で検出力が足りない可能性が高い。その場合は**効きは測れない**と先に認め、成否は TTFB・生の中身の確認だけにする
- 効かなかったときの判断を先に決める（目安・根拠なし）: 4〜6週後に、対象ページの表示回数と掲載順位が事前の週より悪化していない・URL 検査で Google の正規が自分を指す。順位が動かなくても害が無ければ残す
- 入切: `PAGE_BODY_KINDS`（`top,today,venue`）。未設定は差し込まない。戻しは外して再配備か Instant Rollback（オーナーの操作）。入れる順: 観測の段 → 会場 → トップ・/today
- 日々の照合: 既存の `bot-html-parity` は変えず、新しい照合を足す（人の UA の生の文が描画後の DOM にある。**締切で変わる3件は CI の失敗にしない**、値の許容幅を決める）。事後は curl で `data-raw-body` が1つ・`<title>` が1つ・canonical が1本、描画の後は `[data-raw-body]` が0

## 9. 実装の段（承認の後。各 PR は300行5ファイル以内）

| 段 | 中身 |
|---|---|
| 1 | モデルを組む純関数＋ verify（部分集合・断り・禁止語・エスケープ） |
| 2 | 材料の API（配線しない）。`vercel.json` の syd1 の1行はオーナー |
| 3 | 入口（観測の段から。`PAGE_BODY_KINDS` 未設定で出す） |
| 4 | 照合 |
| 5 | 新しい ADR・`seo-architecture-constraints.md` の注記 |

## 10. 未確認

1. 本番の `PAGE_HEAD_KINDS` の値（読んでいない）
2. トップの人の TTFB・LCP・CLS への影響（未計測）
3. 12/19 の決定の正確な文面
4. Google が生の本文と描画後の DOM の違い（締切の3件の入れ替わり）をどう扱うか（推測: 害は小さい）
5. 会場ページのクリックの規模（検出力）

## 11. 審査（2026-12-20）

- `seo-marketer`（P0 無し、P1 3件・P2 4件）: h1 の食い違い・食い合い・会場先行の対照が成り立たない → §3・§3.1・§8 に反映
- `system-architect`（P0 無し、P1 5件・P2 8件）: 部分集合が成り立たない（3件）・h1・head と本文の合流・エスケープ・0件の誤報 → §3・§4 に反映。createRoot の置き換えは二重にならない（確認済み）

## 12. 札で捨てる形（2026-12-21 改訂、同日の審査で直した。オーナー「#5293 を、置いた HTML を札で捨てる形・一覧は朝の値のままで組み直す案を作る」）

旧の弱点2つ（本文が3件で少ない・人のトップが毎回の取得で最悪 +1000ms）は、「画面が3件しか作らない」「人の HTML を CDN に置かない」から来る。ここを直す。この形は ADR-0114 の却下案 C2（関数が HTML をまるごと返し全 UA を rewrite）と同じなので、§12.5 で C2 の却下の理由4つを1つずつ覆す。

### 12.1 中身: レース単位の全件は /today と会場に置き、トップは入口

| ページ | 画面の DOM | 生の本文 |
|---|---|---|
| /today | その日の全レースを作り、絞りに入らない行と4件目からは `hidden` で畳む。「残りを見る」は今の絞り（締切前／全部・場）の中の残りを開き、締切後の行は「全部」の切り替えで出る（`OuterAlertSection.jsx` の `PicksList`、#5374 の時点のコード）。畳んだ行は生の本文と同じ1行の文だけを置き、開いたときに6艇のチップへ置き換える。行は memo にする（理由: 全行に6艇のチップを作るとノードが 257→12,512、絞りの操作が 34〜71ms→162〜308ms（CPU 4倍・288行、#5374 の計測）で INP を悪くする。system-architect の審査で0章の1 の承認の範囲の中、2026-12-21） | 画面の DOM と同じ全レース（締切の順、時刻で変わらない） |
| /venue/N | 変えない（その会場の各R） | 変えない |
| トップ | 今のまま（締切前の3件と「残りを見る」） | 今日の開催の会場ごとの件数と /venue/N・/today へのリンク。レース単位の全件は置かない |

- トップに全レースを置かない理由（審査 SEO P1-2）: /race/{id} は sitemap の外で日替わり。トップ・/today・会場に同じ全件を重ねると、/race へのリンクが毎日数十〜数百本になってクロールが向き、トップと /today の本文がほぼ同じになって食い合う（§3.1）
- 畳んだ文: 人が「残りを見る」で開ける畳みで、人に見せず検索エンジンにだけ見せる隠しではない。ただし Google が畳みの中の文をどれだけ評価するかは**保証なし**（一次出典は承認の前に Google Search Central の spam policies と mobile-first の文書で確かめ、URL と日付をここに書く。未確認）。効きは見えている3件の部分に頼り、畳みの中は「効かなくても害が無い」ことを測る。§7 の「本文を隠す」の却下は「人に開けない隠し」に限る
- 生の本文も4件目から `hidden` にそろえ、`createRoot` の置き換えでの見た目の入れ替わり（CLS）を小さくする（見た目は visual-designer へ）
- 本文の見出し（h2）は画面と同じ「今日の AI予想」の文があればそれを置く（ADR-0089 決定3。h1 は画面と同じまま）
- 断り・選手名を出さない（会場は §3 の改め）・中止と欠場を出さない、は §3 のまま。構造化データ（ItemList 等）は付けない
- 未決（2026-12-21 の審査が挙げた残り）:
  - 畳みに `hidden="until-found"`（ページ内検索で開く）を採るか。今のコードは素の `hidden`
  - 見えている3行の文言と生の本文の文（「1着の見込みが最も高いのは…」）が ADR-0089 決定3（画面と生の本文は同じ文）に照らして食い違う。解き方は実装のセッションが案を出し、決まったら §3・§8 に書く

### 12.2 配り方: 関数で組み、CDN に置き、5分ごとの指紋で捨てる

```
人・Googlebot（AI の UA・bingbot 等は今の bot-page のまま）
  GET / ・ /today ・ /venue/N
    ▼
middleware: 取得をせず、/api/page-html/{top|today|venue/N} へ rewrite するだけ（今の head の差し込みの枝より先）
            クエリは落とす（utm_* で CDN のキーを増やさない）。/today?date= は rewrite しない（人の画面がその日を出す）
    ▼
CDN ── HIT → そのまま返す
    └─ MISS → 関数: 外枠（HTTP で /index.html）＋ head ＋本文を組む。材料は DB を直に読み、関数の中で使い回さない
              成功: Cache-Control: public, max-age=0, s-maxage=min(900, 次の JST 0時までの秒), stale-while-revalidate=0
                    札（`@vercel/functions` の addCacheTag か header。どちらが効くかは未確認）: page-html, page-html-{種類}
              失敗（材料が取れない・JST の今日と違う・例外・時間切れの手前）: **200 で外枠（今の SPA）を no-store**。503 は使わない
              外枠も取れない: 外枠の中身を関数に持たず、今の素通りと同じ index.html へ（全体を try/catch で包む理由を注釈に）
```

- **捨てるきっかけは5分ごとの cron 1本**（書き手ごとに付けると漏れる。欠場は結果の取り込み `api/cron/result` が `race_start_timings.finish_mark='欠'` で書き、中止は `race-status`・`raceInfoWrite`・`dailyReconcile` 等が書く）。cron は入力の指紋（朝の予想の件数と generated_at、中止と欠場の id の集合、開催の一覧、昨日の答え合わせ）を作り、前回と違えば捨てる。鍵は増えない。1日約228回の起動（費用は月 0.1ドル未満の見込み）
- 前回の指紋の置き場は未確認（`scrape_job_state` の報告の欄が使えるか。新しい表なら `db-draft.md`）。自分のページを CDN 越しに取って比べる形は使わない（CDN は地域ごと）
- 捨て方は `dangerouslyDeleteByTag`（消す）。`invalidateByTag` は「古い」印を付けるだけで次の1回は古い物を返すので、日付の境・配備では壊れ方になる
- 捨てる API は Vercel の外では黙って何もしない（`getContext().purge` が無ければ `Promise.resolve()`）。成功は、捨てた後に応答の指紋（`data-raw-body` の属性の値）が変わったことで判定する
- s-maxage に上限（900秒、目安・根拠なし）を置く。札が漏れても15分で直り、0時の後に前日の HTML が残らない
- 一覧は朝の値のまま（ADR-0117 の展示後の値に替えない。替えると決めたら指紋に live の generated_at を足す）。画面の `getAiPicksDay` も朝の値だけを読むので食い違わない

### 12.3 人の待ちと費用

- 待つのは捨てた後の最初の1回だけ。キーは26（トップ・/today・会場24）× 来る地域の数で、関数の起動は1日 数百回の見込み（未計測）
- middleware は今も `/`・`/today`・`/venue/*` で起動しているので増えない
- **前提**: §12.5 の vercel.json の no-store の改め。これが無いと人の取得ごとに関数が起き、Supabase の読みが PV に比例する（ADR-0116 の狙いの逆）
- 費用の内訳は非公開（`~/.config/ryujin/private/infra-cost/`）

### 12.4 古い HTML が消えたファイルを指す（ADR-0114 理由2）

- 配備の後の最初の cron（`deploymentId` が前回と違う）が `dangerouslyDeleteByTag('page-html')` を呼ぶ。s-maxage の上限（900秒）と合わせ、古い HTML の窓を最大でも配備の後の5分＋に縮める
- 画面の側: 動的 import の失敗（`vite:preloadError`）で1回だけ再読み込みする受けと、index.html に入口の script（`main-*.js`）の読み込みの失敗を受けて1回再読み込みする受けを足す（入口の 404 は preloadError に出ず白い画面になる）
- 配備ごとに CDN が分かれるか（ADR-0114 未確認3）と Skew Protection の使い方は未確認

### 12.5 前の決定とのぶつかり

| 決定 | 内容 | 改訂 |
|---|---|---|
| ADR-0114 C2 却下の理由1・vercel.json | 人の HTML（`/`・`/venue/(1〜24)`・`/today`、bot の UA を除く）に `Vercel-CDN-Cache-Control: no-store`。headers は rewrite の前のパスで照合される（ADR-0089 未確認1の結果、#1409） | **オーナーが3つの規則を外すか改める**（作り手は vercel.json の規則を変えない）。先に 215761fe6（2026-02-07「全 HTML ルートで CDN を無効化」、commit に理由なし）の理由を引き、`PAGE_HTML_KINDS` が切のときに静的な index.html が CDN に残っても害が無いかを確かめる |
| ADR-0114 C2 却下の理由2 | 古い HTML が消えたファイルを指す | §12.4 |
| ADR-0114 C2 却下の理由3 | includeFiles の index.html はソースの物 | 外枠は HTTP で `/index.html` を取るので起きない |
| ADR-0114 C2 却下の「人に 5xx」 | rewrite に素通りの道が無い | 関数はどの失敗でも 200＋外枠＋no-store（§12.2） |
| ADR-0117 | 展示後の値は判定の後に画面へ | 一覧は朝の値のまま。整合する |

### 12.6 出す日・入れる順・事前の確かめ

- 承認の後、段1（純関数と /today の全件の DOM）から作る。本文の差し込みは 2027-01-04 の SEO の読みの後（旧 §8 のまま）
- 入れる順: 会場 → /today → トップ（`PAGE_HTML_KINDS`、未設定は今のまま）。会場を先に出す目的は効きの測定でなく、TTFB と生の中身と HIT の確かめ（会場24ページだけでは効きを測る検出力が無い、§8）
- 事前の確かめ（`claude/` の枝は Preview が無いので、人の枝の Preview か本番で入切を切った状態でオーナーが行う）:
  1. `/api/page-html/venue/1` を直に2回取り、`x-vercel-cache` が MISS→HIT
  2. rewrite 経由（`/venue/1`）で人の UA で2回取り、同じく HIT（vercel.json の改めの後）
  3. 札で消した次の取得が MISS
  4. 再配備をまたいで HIT が残るか
- 事後: 人・Googlebot・bingbot の UA で取り、人と Googlebot が同じ本文・bingbot が bot-page／`data-raw-body`・`<title>`・canonical が1つ／中止を1件、5分以内に本文から消える／0時をまたいで前日が残らない／配備の直後に白い画面にならない／HIT の割合と関数の起動回数
- 段: 1 純関数＋/today の全件の DOM（H5）／2 `/api/page-html` の関数（配線しない）／3 指紋の cron と配備の検知／4 middleware の rewrite（既定は切）と vercel.json の改め（オーナー）／5 照合と新しい ADR

### 12.7 未確認

1. 畳んだ文の Google の扱いの一次の出典（§12.1）
2. 札の付け方（`addCacheTag` か header）と、関数の応答の CDN に効くか
3. 配備ごとに CDN が分かれるか・Skew Protection
4. 指紋の前回の値の置き場
5. /today の全レースの生の本文の字数と CLS
6. 215761fe6 で HTML を no-store にした理由

### 12.8 審査（2026-12-21）

- system-architect: 直して進める。P0 2件（vercel.json の no-store が rewrite 先の s-maxage を潰す／人に 503）、P1 6件（作り直しが古い材料を拾う・きっかけの漏れ・invalidate は消さない・捨てる API が黙る・ADR-0114 C2 の整理・入口の script の失敗）。上の §12.2〜§12.6 に反映
- seo-marketer: P1 2件（§7 の却下と hidden の矛盾／トップ・/today・会場に全件を重ねるクロールと食い合い）。§12.1 に反映（トップは入口、全件は /today と会場）。P2 の h2・0時・監視・クエリも反映

### 12.9 2026-12-22 の改め（D83・D85）

出所: 取りまとめの決定の記録 D83・D85、配り方の審査（非公開 `~/.config/ryujin/private/seo/raw-html-content-2026-12-22/delivery-review-2026-12-22.md`）。この節が §0 の4・§12.6 の「2027-01-04 の後」と §12 の対象に優先する。

- **出す日（D83）**: 2027-01-04 の SEO の読みの後、を改める。順（会場 → /today → トップ）と出す前の条件（§12.6）は変えない。年末年始（12/29〜1/3）には有効化を置かない。有効にする日はオーナーが決める（この文書では決めない）
- **狙い（D85）**: Google の順位と Google の AI 要約。人と Googlebot への最初の HTML に本文を入れる。AI のクローラー（ADR-0089 の bot-page の UA 一覧: GPTBot・ClaudeBot・PerplexityBot・OAI-SearchBot・bingbot ほか）は今も bot-page の本文入りの HTML を受けており、そこには手を付けない（bot-page に AI予想の行を足す案は Google に届かないので優先を下げた。#5245 でオーナーが「ボット向け HTML には載せない」と決めた点にも当たる）
- **対象**: トップ・/today・会場に加えて、レースのページ（/race/{id}）も対象だが、作り方は D86 のとおり SSR の見積もりの後。中身は競合との比べを元にする（非公開の `raw-html-content-2026-12-22/spec.md`、調査のセッションが出す）
- **配り方**: 会場・/today・トップは §12.2 のまま（関数が HTML を丸ごと返して CDN に置く。承認済み）。**レースは継ぎ足しでは作らない。SSR の移行の見積もりの後に決める（D86、2026-12-23 朝。オーナー: 「レースのページは継ぎ足しで作らず、SSR の移行の見積もりを先に出す形でよい」）**。案 M（head の差し込みに本文の断片を足す）は D85 の時点の候補で、審査の指摘（`fetchBoth` の一括の時間切れで head まで落ちる／`/api/page-body` に syd1 の行が無い／過去レースの長尾が CDN で冷える）とともに記録に残すだけ。レース向けの下ごしらえ（#5470）は閉じた。ADR は SSR の見積もりの結果で書く
- **最初の HTML の head（トップ・/today）**: 外枠にあるのは title（トップは画面と別の字）と og だけで、description・canonical は無い。本文を入れても head は外枠のままになるので、トップと /today の head（title・description・canonical、/today は BreadcrumbList）を純関数で作り（#5468）、page-html の関数が差す（次の PR）。人のトップ画面の見出しは h2「🏁 本日開催中のレース {日付}」で h1 が無いので、本文のトップの見出しは画面と同じ字にそろえる（ADR-0089 決定3）
- **関数の地域と同梱ファイル（コードで確かめた。`vercel.json` の `functions` の行が要る）**: `api/page-html/**` は `functions` に行が無く、既定の地域で動く（page-head は syd1）。さらに `getJaT`（`api/_lib/botPage.js`）は `src/locales/ja/common.json` を `readFileSync` で読むので、`includeFiles` が無いと本番で ENOENT になり、`PAGE_HTML_ENABLED=1` にしても「error」で外枠だけを返す（本文が出ない）。page-head と同じ `{"regions": ["syd1"], "includeFiles": "src/locales/ja/common.json"}` の行が要る
- **cron の枠**: `vercel.json` の `crons` は100本で満杯。page-html-purge の行は BOA-1777（時だけ違う14本を1行にまとめて空ける）の後に足す。それまで札の消し方は、CDN の `s-maxage`（最大900秒、JST の0時まで）に頼る（古い HTML が最大15分残る。配備の検知は cron が入るまで無い）
- **`vercel.json` の差分案（オーナーの Approve 待ち。作り手は変えない、AGENTS.md 安全の4）**:
  1. 人の `/venue/(1〜24)` の no-store の規則（`source` は `/venue/((?:[1-9]|1\\d|2[0-4]))`、`missing` の UA 除外つき、3つの header）を外す。最初の対象は会場だけ。/today・トップの規則は、その順の時に外す
  2. `functions` に `"api/page-html/**/*.js": {"regions": ["syd1"], "includeFiles": "src/locales/ja/common.json"}` を足す
  3. `scripts/maintenance/verify-middleware-routing.js` [7]（no-store の規則の `missing` の UA 正規表現6か所の一致）の数を、外した分だけ直す（既存の verify の期待の変更なので、PR 本文に宣言する）
  - 確かめは §12.6 の1〜4（本番か人の枝の Preview、オーナー）。#5439 で関数が CDN 用の2つの header も付けるので、規則を外さなくても上書きされるかを先に見られるが、鍵ごとの上書きは未検証で、ADR-0089 の #1409（2026-10-12）は「headers は rewrite 前のパスで照合され、no-store が応答に残った」だった
