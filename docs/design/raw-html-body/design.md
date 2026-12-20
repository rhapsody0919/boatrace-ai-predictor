# 生の HTML に今日の AI予想の本文と内部リンクを入れる（トップ・/today・/venue/{1〜24}）

状態: **設計とモックだけ（2026-12-20、審査で改訂）。載せる中身はオーナー未承認。承認までコードを書かない。**
根拠の記録（非公開）: `~/.config/ryujin/private/seo/serp/ai-words-competitor-structure-2026-12-20.md`。数字はここに写さない。
つなぎ: `docs/design/today-yesterday-answers/design.md`（/today の最上部の「昨日の答え合わせ」。生の本文にも同じ文字を出す）。

## 0. オーナーに求める承認（4点）

1. **載せる中身**（§3）。モックは `mock/raw-bodies.html`。**画面の初期表示の部分集合に限る**ので、トップ・/today の AI の見込みは画面と同じ「締切前の3件」まで（§3 の選択A・B）
2. **決め直し**（§5）: #5245「ボット向け HTML には載せない」と 12/19「生の HTML の要約は未承認」を、**AI の UA・bingbot 等（今の bot-page の対象）を除く全 UA に同じ本文**を出す形に限って改める
3. **h1 の扱い**（§3）: 生の h1 は画面の h1 と同じ文にする。SEO 上の h1 に変えるなら画面の h1 の変更（別の票）
4. **出す日**: 推奨は 2027-01-04 の SEO の読みの後（§8）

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
