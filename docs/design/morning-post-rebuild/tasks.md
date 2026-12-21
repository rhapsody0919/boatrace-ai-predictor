# 毎朝の /today の X 投稿の作り直し — tasks

1つの PR は 300行・5ファイル以内（`verify-pr-size.js` が数える。新しい verify は数えない）。

| PR | 中身 | 主なファイル | 依る物 |
|---|---|---|---|
| 0 | この設計 | docs/design/morning-post-rebuild/ | — |
| 1 | 材料の形（typedef）・型の選び方 | scripts/lib/pure/morningMaterial.js・scripts/lib/pure/morningPostType.js・verify-morning-post-type.js | — |
| 2 | 本文の組み立てと検査 | scripts/lib/pure/morningPost.js・scripts/lib/snsMorningPostCheck.js・verify-morning-post-body.js | 1 の typedef |
| 3 | 画像の HTML（型1 早見表・型2 答え合わせ） | scripts/lib/pure/morningImageA.js・verify-morning-post-image.js | 1 の typedef |
| 4 | 画像の HTML（型3 新人・型4 優勝戦）と `screenshotHtml` | scripts/lib/pure/morningImageB.js・api/_lib/snsHeadless.js・新しい verify | 1 の typedef |
| 5 | `/x/today` の札に m1〜m4 | middleware.js・verify-x-today-redirect-m.js | — |
| 6a | 材料の読み取り・時刻の組・source_data・store の口 | scripts/lib/snsMorningMaterial.js・snsTodayPlannerParts.js・snsTodayPlannerSource.js・snsTodayPlannerStore.js | 1 |
| 6b | 計画への配線（cursor.today_body・型の保存・作り直し・撮影） | snsTodayPlanner.js・snsTodayPlannerSteps.js・api/cron/sns-auto-plan.js・verify-morning-post-plan.js | 2〜4・6a |
| 7 | 切り替え（本番の SQL 1文、人の手。Q6） | — | 済み（12/21 14:35、オーナー）。効くのは 6b が本番に出てから |
| 8 | （後で）v3・型 b の組み手を外す | snsTodayDigestV3*.js ほか | 7 の後1週間 |

- PR1 の typedef を先に push し、PR2〜4・6a はその枝の形に合わせて並べて作る（材料の形の衝突を防ぐ）
- PR3 は見本の台本の写しで 200〜300行の見込み（推定）。超えるなら型1 と型2 を分ける

## 各 PR の終わりの形

- 1: 12/21 の材料で型1 が選ばれ、昨日が型1 なら型2/3 に回る。SG〜G3 の優勝戦の日は型4、一般戦と QC は外れる
- 2: 4つの本文が「見本の文の型＋規則で選んだ3件」に一致。件数の決まりと検査が働く
- 3・4: 4枚の HTML が見本の値を含み、Linux の CI で 1080 幅の PNG が撮れ、要の数字が上の 1350px にある。型4 は SG〜G3 の形で visual-designer に1回見せる
- 5: `/x/today?d=2026-12-23-m1` の転送先に utm_content が残る
- 6b: cursor の無い日は v3 のまま（既存の verify が無傷）。"morning" の日は 08:15 の組で下書きができ、欠場が出たら作り直す
- 7: 初日の 08:15 の下書き（Slack）を確かめ、画像が X でどこで切られるかを見る

## 見込み（最短）

| 日 | 何が | 決めている制約 |
|---|---|---|
| 12/21 | PR0 を出す。PR1 の typedef を先に出し、PR2〜5・6a を並べて着手 | なし |
| 12/22 | PR1〜5・6a を出し CI を緑に。6b を出す | 6b は 2〜4・6a のマージが要る（窓口のマージ） |
| 12/23 05:45 | 6b が本番に出る最短（12/22 中にマージ） | 配備は1日3回の定時（ADR-0106） |
| 12/23 08:15 | 切り替えの SQL の後、最初の投稿の最短 | 上の配備（Q6 の切り替えは済み） |

- Q1〜Q6 は 12/21 に全部決まった（spec の「聞いた点と答え」）
- 出した PR（12/21）: 0 #5320・1+2 #5333・3 #5326・4 #5327・5 #5323・時刻の組 #5331。材料の読み取り（6a の残り）は #5333 のマージの後
