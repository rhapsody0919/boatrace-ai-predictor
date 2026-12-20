# 追記: /ai-prediction が Google に認識されていない件と、生の HTML の設計への根拠の追加

`design.md`（#5293、承認済み）への追記。設計の本体は変えない。調べ元（非公開・数字は写さない）: `~/.config/ryujin/private/seo/unverified-2026-12-20/README.md`、マーケの取りまとめ（2026-12-20 夜）。

## 1. 根拠の追加（`design.md` §1 の背景に足す）

- 上位に出ている AI予想の専門サイトのうち、BOAT EDGE・バラクーダ・aiboatrace は龍神（2025-12 登録）より**新しい**（登録 2026-03・2026-09・2026-06）。3つとも生の HTML に本文がある。**ドメインの年数は主因でない**（確。被リンクは未測定で、オーナーが外部ツールで1回見る必要がある）
- 小さく新しいサイトも上にいる（推定の規模が龍神に近い物もある）。生の HTML の作りの差が、確かめられた差の中で一番はっきりしている。ただし因果は未検証（11/10 より前も同じ作りで5位台）

## 2. /ai-prediction が Google に認識されていない（12/14 の URL 検査）

事実（確かめた）:
- 12/14 の URL 検査で「URL が Google に認識されていません」（クロール無し）。sitemap には載っている
- 生の title はトップと同じで `data-page-head` 無し（本番を `curl` 読み取りだけ、12/20 夜、人の UA と Googlebot の UA）。`/venue/1` は差し込めている
- コード: `/ai-prediction` は middleware の matcher と `pageHeadRoute`・`headOf` に入っている（#4902）。差し込むのは **`PAGE_HEAD_KINDS` に `aiPrediction` があるときだけ**（`api/_lib/pageHeadMiddleware.js:145`）。ADR-0114 の 2026-12-14 追記も「足すまで切れている。足すのはオーナー」と書く

未検証:
- 本番の `PAGE_HEAD_KINDS` の値（環境変数は読んでいない）。`aiPrediction` が無い、は推測
- ほかの原因（外枠の取得失敗・description か canonical が既にある素通り）は否定していない。素通りのログ1行で区別できる
- head を入れれば Google が認識する、は保証が無い。**認識されていない原因は「発見」（リンク・sitemap の処理）で、title の差し込みは発見を直さない**。head の差し込みが効くのは、クロールされた後の見え方

### 2.0 反映（2026-12-20 夜、窓口の連絡）

オーナーが本番の `PAGE_HEAD_KINDS` に `aiPrediction`・`racesIndex`・`dateList` を足した。**効くのは次の配備（JST 05:45）から**。これで上の「足す手順」の1・2は済み（値の確認は窓口の連絡による。環境変数は読んでいない）。残りは配備の後の確かめ（人の UA・Googlebot の UA で `curl`、title が1つ・canonical が1本・`data-page-head`）。「`PAGE_HEAD_KINDS` に `aiPrediction` が無い」は、この連絡で事実になった（足す前の本番の値は未確認のまま）。

### 足す手順（オーナーの操作。コードは変えない）
1. Vercel の Production の環境変数 `PAGE_HEAD_KINDS` の値の末尾に `,aiPrediction` を足す（既存の値は消さない）
2. 再配備（Redeploy）。環境変数は配備で効く
3. 確かめ: 人の UA と Googlebot の UA で `curl https://www.boat-ai.jp/ai-prediction` し、`<title>` が1つで「AI予想の仕組みと成績｜…」、`link rel=canonical` が1本、`data-page-head` が付く（`verify-page-head-ai-prediction.js` は CI で別に通っている）
4. 戻し: 値から `aiPrediction` を外して再配備
- 時期: title・meta を固定した 1/4 の SEO の読みと**同じ週は避ける**（`/ai-prediction` は Google に未認識で、トップの測りへの混ざりは小さい見込みだが、未検証）。オーナーの判断

## 2.1 トップ・/today・/ai-prediction の対象の表（コードで確かめた、2026-12-20 23:35 の追加の事実を受けて）

追加の事実（マーケ、一般のブラウザの UA で `curl` 各1回）: 生の title は `/`・`/ai-prediction`・`/today` の3つとも同じ（トップの title）、canonical の link は3つとも無い。

head を差し込む対象（`src/pure/pageHead.js` の `pageHeadRoute`・`pageHeadListRoute`・`pageHeadApiRoute`）:

| 種類 | パス | 材料 | 効かせる操作 |
|---|---|---|---|
| `aiPrediction` | `/ai-prediction` | 要らない（定数） | `PAGE_HEAD_KINDS` に足す |
| `pastVenue` | `/races/{日}/{会場}` | URL だけ | 同上 |
| `racesIndex`・`dateList` | `/races`・`/races/{日}` | 要らない | 同上 |
| `venue`・`race`・`racer`・`meet` | `/venue/N`・`/race/{id}`・`/racer/{4桁}`・節 | `/api/page-head` | 同上 |

- **`/` と `/today` はこの表に無い**（`pageHeadRoute` 等が null を返す。`grep` でも `today` の種類は無い）。**対象外で、環境変数を足しても効かない**。ADR-0114 決定1が「トップ・/today・ブログ・言語版は第1段に入れない」と決めたため（トップは title が `index.html` と同じ）。マウントの後に React が title・canonical を書き換える（`MorningDataDigest.jsx` の `useSocialMeta`・`<title>`・`canonical`）
- `/ai-prediction` は**対象だが切れている**（上の2。`PAGE_HEAD_KINDS` の値は未検証）
- canonical が3つとも無いのは、`index.html` に静的な canonical が無い設計（ADR-0084・`seo-architecture-constraints.md`）。ページごとの canonical は差し込みか React が足す
- 含意: `/today` の生の title・canonical を変えるには、**新しい種類（`today`）を表に足す変更**が要る。これは「title・meta は変えない（1/4 まで）」の制約の対象で、1/4 の読みの後の別の票。本文の差し込み（`design.md`）は head を変えない

## 2.2 /today を head の差し込みの対象（新しい種類 `today`）に足すか — 判断: **足す。ただし本文の差し込みと同じ日に、1/4 の読みの後**

足す理由（根拠はコード）:
- **本文だけ入れると食い違う**: `design.md` §3 は /today の生の h1 を画面の `H1`（`MORNING_DIGEST_META.h1`）にする。head を入れないと、生の h1 は /today 固有、生の title はトップと同じ、になる（seo-marketer の P1「h1 と title の食い違い」）。head と本文は同じ文言の出所（`src/data/morningDigestCopy.js` の `MORNING_DIGEST_META`: title・description・canonical・h1）で、画面・AI クローラーのスナップショットもこれを読む
- **材料が要らない**: `aiPrediction` と同じ型（定数だけ）。`pageHeadRoute` に `/today` を1行足し、`headOf` が `MORNING_DIGEST_META` から作る。API の関数は作らない。`?date=` は材料にしない（canonical は常に `/today`、画面と同じ。クエリを head の材料にしない決定2のとおり）
- 生の canonical が無い（ADR-0084 の設計）ので、`/today?date=…` を含めて自分を指す canonical が入るのは、画面の「薄いページを量産しない」（`MorningDataDigest.jsx:424`）と一致する

足さない場合の害: 本文を出したのに title・canonical がトップと同じ、のまま残る。トップとの食い合い・正規の取り違え（トップが正規に選ばれる）が残る（観測は未確認。/today の最後のクロールは 11/28 と取りまとめが報告）。

条件・時期:
- /today の生の title が変わる＝「title・meta は 1/4 の読みまで変えない」の対象。**本文の差し込みと同じ日（2027-01-04 の読みの後）に、`PAGE_HEAD_KINDS` に `today` を足す**。それまでコードだけ先に入れてよい（環境変数が無ければ切れている。`aiPrediction` と同じ）
- ADR: 決定1「トップ・/today は入れない」を改める。**新しい ADR（本文の差し込みの ADR と同じ）に「/today を足す」を含め**、ADR-0114 には「2026-12-xx 追記: /today を足した。理由は ADR-NNNN」の1行だけを足す（本文を書き換えない。番号は PR を作る時点の最大＋1）
- 範囲: /today だけ。トップ `/` は title が `index.html` と同じで、足すのは canonical だけ。**今回は足さない**（title・meta を変えない条件に近く、効きの読みを混ぜる。本文の効きを見た後に別に決める）
- 確かめ: `verify-page-head-ai-prediction.js` と同じ型の新しい verify（`MORNING_DIGEST_META` と `headOf` の値が一致・`?date=` が材料に入らない・title が1つ・canonical が1本）。AI の UA は今の bot-page/スナップショットが先に勝つ（head の値は同じ定数）
- 実装の段: `design.md` §9 の段1〜2の間に1段（種類 `today` の純関数＋ verify。300行5ファイル以内）

## 3. トップ・/today の生の HTML から /ai-prediction への内部リンク

- マーケの知らせは「内部リンクは `OuterAlertSection.jsx:392` の1本だけ」。**コードでは1本ではない**。画面（JS の後）には次がある:

| 場所 | 部品 | 出るページ |
|---|---|---|
| トップの AI の紹介 | `HomeAiIntro` の `AiPredictionEntryLink`（`linkSource="top"`、「AI予想の仕組みと成績」＋注記） | トップ |
| 今日の AI予想の注記 | `OuterAlertSection.jsx:392`「AI予想の仕組みを見る ›」 | トップ・/today |
| フッター | `Footer.jsx:32` | 全ページ（JS の後） |
| レース詳細の AI予想タブ | `RaceAiPredictionTab.jsx:180` | レース詳細 |

- 生の HTML は、承認済みの「画面の初期表示の部分集合」の範囲で、**画面にあるリンクを置ける**: トップは `HomeAiIntro` のリンクと `OuterAlertSection` の注記のリンク、/today は `OuterAlertSection` の注記のリンク。文言は画面と同じ定数（`AI_PREDICTION_ENTRY`）を使う（`design.md` §3 の表のモックにあるリンクはこの形に合わせる）
- 初期表示に入るか（折りたたみの中でないか・読み込みの待ちの後にだけ出ないか）は、実装の段1で DOM を確かめる（未確認）。`OuterAlertSection` の注記は取得の待ちの後に出る（`data.status !== "loading"`）ので、生の HTML では「予想が出ない朝」でも出すかを決める要る
- 画面に無いリンクを生の HTML にだけ足すのは範囲外。**足すなら画面側に置く別の票**（案: /today とトップの上段に常設のリンクを1本。H5。フッターは全ページに JS の後にしか出ないので、生の HTML の発見の経路にならない）
- 発見の経路の別の手: sitemap は既にある。Search Console の「URL 検査→インデックス登録をリクエスト」はオーナーの操作（回数に上限あり）
