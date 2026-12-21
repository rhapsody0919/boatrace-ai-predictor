# 毎朝の /today の X 投稿の作り直し — tasks

1つの PR は 300行・5ファイル以内（`verify-pr-size.js` が数える）。PR1〜4 は互いに依らないので並べて作る。PR5 は 1〜4 の後。

| PR | 中身 | 主なファイル | 依る物 |
|---|---|---|---|
| 0 | この設計（spec・plan・tasks） | docs/design/morning-post-rebuild/ | — |
| 1 | 材料の読み取りと型の選び方 | scripts/lib/snsMorningMaterial.js・scripts/lib/pure/morningPostType.js・verify-morning-post-type.js | — |
| 2 | 本文の組み立てと検査（4つの型・共通の節・応援の一言） | scripts/lib/snsMorningPost.js・verify-morning-post-body.js | — |
| 3 | 画像の HTML（型1 早見表・型2 答え合わせ） | scripts/lib/snsMorningImageA.js・verify-morning-post-image.js | — |
| 4 | 画像の HTML（型3 新人・型4 優勝戦）と `screenshotHtml` | scripts/lib/snsMorningImageB.js・api/_lib/snsHeadless.js・verify の追記 | — |
| 5 | 計画への組み込みと切り替え（時刻の組・body "morning"・config の current） | snsTodayPlanner.js・snsTodayPlannerSteps.js・snsTodayPlannerParts.js・config/today-variants.json・verify-morning-post-schedule.js | 1〜4 |
| 6 | （後で）v3・型 b の組み手を外す | snsTodayDigestV3*.js ほか | 5 が1週間動いた後 |

## 各 PR の終わりの形

- 1: 12/21 の材料（見本の data/ の値を試験の材料に写す）で型1 が選ばれ、昨日が型1 なら型2/3 に回る
- 2: 4つの本文が引き渡しの全文と1字違わず一致（数字は材料から）。検査が番号つきの行・断りの欠け・長さの超えを落とす
- 3・4: 4枚の HTML が見本の値を含み、Linux の CI で 1080 幅の PNG が撮れる。375・1440 の撮りは画面でないので要らない。見た目は visual-designer に1回見せる
- 5: shadow で1回動かし（本番の mode が shadow の日の結果は Slack・report に出る）、live の初日の 08:15 の投稿を確かめる

## 見込み（最短）

| 日 | 何が | 決めている制約 |
|---|---|---|
| 12/21 | PR0 を出す。審査（design-reviewer・copy-marketer）の後に PR1〜4 を並べて着手 | なし |
| 12/22 | PR1〜4 を出し、CI を緑にする。PR5 を出す | PR5 は 1〜4 のマージが要る（窓口のマージ） |
| 12/22 17:45 | PR5 が本番に出る最短 | 配備は1日3回の定時（ADR-0106） |
| 12/23 08:15 | 新しい型の最初の投稿の最短 | 上の配備と、Q2（承認の設定）の答え |

- Q1（型4 の条件）は答えを待たずに推奨の値（SG・G1）で作り、答えで定数を変える
