# /my のタスク（tasks）

前提: モックのオーナー承認（`mock/APPROVED.md`）の後に T1 から。1タスク＝1PR、300行5ファイル以内（`prSize.js` が数える）。画面が変わる PR は boatrace-fan-reviewer で P0・P1 が0まで。

```mermaid
flowchart LR
  T1["T1 保存の純関数\n＋part の表"] --> T2["T2 保存の hook\n＋my_holder"] --> T3["T3 /my の画面\n今日の3部品"]
  T3 --> T4["T4 選手・会場の部品\n＋部品を足す板"]
  T3 --> T5["T5 入口\nヘッダ・足す・留める"]
  T4 --> T6["T6 公開\nフラグを上げる"]
  T5 --> T6
  G["GA4 の登録（オーナー）"] -- "2日以上前" --> T6
```

## T1 保存の純関数と part の表

- 変える: `src/pure/indicatorLayout.js`（新）・`src/pure/myParts.js`（新）・`scripts/maintenance/verify-my-layout.js`（新）
- 中身: spec §3 の形の parse・normalize・add・remove・move・prune（過ぎたレース）。part の表（7種の名のキー・params の検め・`wide`・`judgement`・既定の3つ）。上限12・同じ主語の重複
- 確かめる: raceId の形（レース詳細の URL の id、`YYYY-MM-DD-場-R`）を今のコードで確かめて検めに使う
- done: verify が spec §3 と plan §6 の場合を全部通る。`verify-pure-imports.js` が通る

## T2 保存の hook と my_holder

- 変える: `src/hooks/useIndicatorLayout.js`（新）・`src/pure/visitDays.js`（`myHolder`）・`src/utils/analytics.js`（`visit_day` に `my_holder`）・verify の追加
- 中身: plan §2。`getServerSnapshot` は unread。書けない時は "save_failed"
- done: unread → default/saved/empty/newer/broken の移りを verify（hook の外の純関数で）で照らす。`visit_day` の引数を照らす既存の試験に `my_holder` の場合を新しいファイルで足す（既存の期待値は変えない）

## T3 /my の画面と今日の3部品

- 変える: `docs/design/my-dashboard/content-index.json`（新しいページの決まり。設計の PR は5ファイルの線で入れていない）・`src/pages/MyDashboard.jsx`（新）・`src/components/my/`（枠・3部品の入口・partComponents）・`src/AppRouter.jsx`（`my` の Route）・`src/config/featureFlags.js`（`MY_DASHBOARD_PUBLIC=false`）・ja の訳のキー
- 中身: screens §1〜3（並べ替え・外す、空の状態、既定の帯）、§5 の3部品、noindex、`my_open`・`my_part_remove`・`deep_link_click`。`inCaution.disclaimer`・`home.aiIntro.ageNotice`
- 確かめる: `getPredictions` が同じ日の取りをまとめるか（plan §3）
- 5ファイルを超える見込み。超えたら「枠と画面」と「3部品」に分ける
- done: `e2e/my-dashboard.spec.js` の既定・外す・並べ替え・壊れた保存・別タブ、`e2e/layout/my-dashboard-layout.spec.js`。ライトとダークのスクリーンショットをモックと並べる（mock-diff-checker）

## T4 選手・会場の部品と「部品を足す」の板

- 変える: `src/components/my/` の2部品の入口と板・必要なら絞りの関数を `src/pure/` へ移す
- 中身: spec §2 の `racer.courseStats`・`venue.courseFirstRate`、screens §3 の板（☆から主語を選ぶ・☆0の案内・上限）。`my_part_add`（`my_entry: my_page`）
- 先に読む: plan §3 の2部品の取り方。直しが大きければこの2つを外してオーナーに知らせる
- done: 元のページと /my の値が同じ（E2E）。☆0・☆ありの両方

## T5 入口（ヘッダ・マイに足す・マイに留める・トップのリンク）

- 変える: `src/components/Header.jsx`・選手ページと会場ページの節の見出し・レース詳細のタブの上・`FavoriteRunsSection` の右上、`race.pins` の部品
- 中身: spec §4（ja だけ・フラグの裏）、screens §4・§5 の `race.pins`。`my_entry` を `location.state` で渡す
- done: 375px のヘッダが1行に収まるか（収まらなければ☰ の中へ。オーナーの判断を PR 本文に）。足す→/my に出る→もう一度押すと外れる、の E2E

## T6 公開

- 前提: T1〜T5 がマージ済み、オーナーが GA4 にディメンション4つを登録して2日以上
- 変える: `MY_DASHBOARD_PUBLIC = true` の1行と、`docs/knowledge/measurement.md` に事象の1行
- done: 公開から4週後に measurement-planner が spec §6 の見方で読む（起票は T6 の PR で）
