# /my のタスク（tasks）

前提: モックのオーナー承認（`mock/approved.md`）の後に T1 から。1タスク＝1PR、300行5ファイル以内（`prSize.js` が数える。新しい e2e・verify は数えない）。`src/` と `docs/` を混ぜない。画面が変わる PR は boatrace-fan-reviewer で P0・P1 が0まで。

```mermaid
flowchart LR
  D0["D0 docs\n承認の記録"] --> T1
  T1["T1 保存の純関数\n＋part の表"] --> T2["T2 保存の hook\n＋効きの記録"] --> T3a["T3a 枠と画面\n＋ドラッグ"] --> T3b["T3b 既定の4部品"]
  T3b --> T3c["T3c SG・G1 と今日の開催\n＋既定を6つに"] --> T5c["T5c 気になるレース"] --> T4["T4 選手・会場の部品\n＋足す板"]
  T3b --> T5a["T5a ヘッダ＋トップのリンク"]
  T4 --> T5b["T5b 選手・会場の＋マイボードに足す"]
  T5a --> T6["T6 公開"]
  T5b --> T6
  G["GA4 の登録（オーナー）"] -- "2日以上前" --> T6
```

## D0 docs（承認の直後）

- `mock/approved.md`・モックの画像。docs だけの PR。`content-index.json` は `released`（公開日）が要るので T6 の後の docs の PR で足す

## T1 保存の純関数と part の表

- 変える: `src/pure/indicatorLayout.js`（新）・`src/pure/myParts.js`（新）・`scripts/maintenance/verify-my-layout.js`（新）
- 中身: spec §3。生の items を受けて生の items を返す parse・normalize（描く物の絞り）・add・remove・move・prune。part の表（8種の名のキー・params の検め・`judgement`・既定の4つ・`aliases`）。raceId は `parseRaceId`
- done: verify が spec §3 と plan §7 の場合を全部通る（知らない card が残る場合を含む）。`verify-pure-imports.js` が通る

## T2 保存の hook と効きの記録

- 変える: `src/hooks/useIndicatorLayout.js`（新）・`src/pure/myEffect.js`（新）・`src/utils/analytics.js`（`my_effect` を送る1関数）・verify 2本
- 中身: plan §2。`visit_day` は変えない（`verify-visit-day.js` が引数のキーを固定している）
- done: 状態の移り（default/saved/empty/newer/broken）と効きの記録を verify で照らす

## T3a /my の枠と画面（556行で線を越えたので3本に分ける: 1 枠 #4084・2 ⋯と元に戻す・3 ドラッグとキーボード）

- 変える: `src/pages/MyDashboard.jsx`（新）・`src/components/my/MyPartFrame.jsx`・CSS・`src/AppRouter.jsx`（`my`）・ja の訳のキー
- 中身: screens §1〜3（ドラッグの並べ替え・⋯で外す・空の状態・既定の帯）、plan §4 のドラッグの作り方の比べ、noindex、`my_open`・`my_part_remove`、`home.aiIntro.ageNotice`、`MY_DASHBOARD_PUBLIC=false`（`featureFlags.js` は6ファイル目になるなら T3b へ）
- done: `e2e/my-dashboard.spec.js`（部品の中身は仮の1つで）・`e2e/layout/my-dashboard-layout.spec.js`

## T3b 既定の4部品

- 変える: `src/components/my/` の3つの入口・`partComponents.js`・`FavoriteRunsSection`（行だけ・題なし・計測の名の props）・`VenueGridPage` の取りの hook の切り出し
- 中身: spec §2 の `my.upcomingDeadline`・`my.todayInCaution`・`my.favoriteRuns`・`my.formRanking`、0件の文、失敗は InlineFetchError。`my_part_click`
- 5ファイルを超えたら「締切・注意度」と「☆選手・勝率の変化」に分ける
- done: 既定の4つが値で出る・1つの失敗で他が出る・トップの見た目が変わらない（E2E）。ライトとダークをモックと並べる（mock-diff-checker）

## T3c 既定を6つにする（オーナー 2026-12-02）

- 変える: `src/pure/myParts.js`（2つの card・既定の6つ）・`src/components/my/` の2つの入口・`partComponents.js`・ja の訳
- 中身: 今日の SG・G1（元は `src/components/race/SgNowBanner.jsx`、`venuesData` を受ける。無い日は0件の文）と今日の開催（元は `src/components/race/VenueGrid.jsx`、24会場。縦に長いので既定の末）。☆0の `my.favoriteRuns` の中の SG・G1 の案内は、新しい部品と二重なのでどちらかに寄せる（実装の前に決める）。案はサブエージェントの調べ（未検証: 高さ・取りが1つにまとまるか）
- done: 既定の6つが値で出る・SG・G1 の無い日の0件の文（E2E）。375px で1画面目に何個入るかを記録する

## T5c 「＋気になる」と気になるレースの部品（`race.pins`）

- 2本に分ける（取りまとめ 2026-12-03）: T5c の2（`race.pins` の中身）を先に、T5c の1（決まりの純関数 `togglePinItems`・ボタンの部品 `RacePinButton`）を後に
- 変える: `race.pins` の入口と行・`src/pure/myParts.js`（`togglePinItems`・`isPinned`）・`src/components/my/RacePinButton.jsx`・ja の訳
- 中身: 今日のレースだけ。「HH:MM 時点」と「更新」（plan §3）。`my_pin_add`（`my_entry: race_page`）
- done: 中身は E2E（締切の早い順・状態・更新で取り直す・0件）。決まり（足す・外す・最後の1つで部品ごと外す・10件・12個・昨日のレース）は `verify-my-race-pins.js`
- レース詳細への差し込みは T6 へ回す（取りまとめ 2026-12-03 の決め B）: 入口は `MY_DASHBOARD_PUBLIC = false` の定数で公開まで出さず（plan §6）、試験の時だけ出す道（`readPreviewFlag`・env・define）も作らないため、ボタンを押す E2E はページに差し込む T6 で行う

## T4 選手・会場の部品と「部品を足す」の板

- 変える: `src/components/my/` の2つの入口と板・`RacerOfficialStats`（`CourseSection` の export）・`my.favoriteVenuesToday` の入口・`FavoriteVenueChips`（計測の名の props）
- 中身: spec §2 の3部品、screens §3 の板（☆から主語を選ぶ・選手名は `getAllRacersLite`・☆0の案内・上限）。`my_part_add`（`my_entry: my_page`）
- 5ファイルを超えたら板と部品を分ける
- done: 元のページと /my の値が同じ（E2E）。☆0・☆ありの両方。`CourseSection` が2列の幅に収まる

## T5a ヘッダとトップのリンク / T5b 選手・会場の「＋マイボードに足す」

- T5a: `Header.jsx`・`FavoriteRunsSection` の右上・訳。375px で1行に収まるか（収まらなければ☰ の中。PR 本文にオーナーの判断を）
- T5b: 選手ページ・会場ページの節の見出しのボタン（共通の部品1つ）。spec §4 の既定の4つ＋1つ・newer と broken で押せない・☆も付ける・☆の上限・☆を戻す
- done: 足す→/my に出る→外れる、保存が無い人が足すと4つになる（E2E）

## T6 公開

- 公開の単位（オーナー 2026-12-01）: 今日のボード＋レースボードの既定4部品（`race-board.md` の R1a〜R1c・R2 の勝率・R3b の得点率・R4 の2連率）がそろったら公開し、残りの部品は後から足す
- 前提（オーナー 2026-12-08 に足した）: レース詳細の部品化（`docs/design/indicator-parts/` の完了の線）が全部終わってから公開する。T6 の PR は、部品化の取りまとめが完了を知らせるまで出さない
- 前提: 上がマージ済み、オーナーが GA4 にイベント範囲4つ・ユーザー範囲2つ（spec §6）を登録して2日以上。ヘッダの出し分け（1割・4週、`my_arm`）を T5a で入れておく
- 変える: `MY_DASHBOARD_PUBLIC = true` の1行と、入口の差し込み（レース詳細のタブの上の `RacePinButton`。T5c から回した）。`docs/knowledge/measurement.md` の1行と `content-index.json`（`static_pages: ["/my"]`、`released` は公開日）は別の docs の PR
- done: ＋気になる→/my に出る→もう一度押すと外れる（E2E、T5c から回した）。公開から4週後に measurement-planner が spec §6 の見方で読む（起票は T6 の PR で）

## T7 AI予想の部品（オーナー 2026-12-12）

- 決定（原文）: 「イン崩れ注意度とAI 予想は別の部品の認識だけど」「AI予想は別の部品として出せるようにしたい。ただ、AI予想も5.6号艇アラーととか、いくつかあるはず。それらも分けて出せた方が良い」
- イン崩れ注意度（`my.todayInCaution`・レースボードの札の注意度）は今のまま。AI予想に替えない
- AI予想は種類ごとに別の部品にし、「部品を足す」の板から足せる側に置く。既定の並び（今日の6つ・レースの4つ）は変えない。T6 の公開の単位にも入れない
- 部品の候補（中身は `docs/design/outer-boats-alert/spec.md`。元の画面の部品を props で使い、写しを作らない）

| ボード | 部品 | 元 | 今 |
|---|---|---|---|
| 今日 | 外枠が絡みやすいレース（5号艇・6号艇アラート） | FR-1、`OuterAlertSection` | 実装済み・非公開（`OUTER_ALERT_PUBLIC`） |
| 今日 | 今日走る新人と新人の節目 | FR-2 | 未実装 |
| 今日 | 今日の女子戦 | FR-3 | 未実装 |
| レース | 着順の見込み（6艇の1着・2着以内・3着以内） | FR-4、`OuterAlertPredictionCards` の「着順の見込み」 | 実装済み・非公開 |
| レース | 1着・2着の見込み・3連単の見込み | 同じ部品の残りの2枚 | 実装済み・非公開 |

- 各部品は元の機能の公開の旗に従う（元が非公開の間は板にも出さない）。足すのは元の機能が公開された後、1部品1PR
- 断り: 予想を出す部品なので、それぞれに「結果を保証しない」（AGENTS の断り）。買い目・回収・的中は出さない（outer-boats-alert spec の言葉）
