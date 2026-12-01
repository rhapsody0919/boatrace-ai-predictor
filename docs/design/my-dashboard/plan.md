# /my の作り方（plan）

## 1. 形

```mermaid
flowchart LR
  subgraph pure["src/pure（React なし・Node からも読める）"]
    L["indicatorLayout.js\nparseLayout・normalizeLayout\naddItem・removeItem・moveItem・pruneItem"]
    P["myParts.js\npart の表: 名のキー・params の検め・wide・judgement・既定の3つ"]
  end
  H["src/hooks/useIndicatorLayout.js\nuseSyncExternalStore＋getServerSnapshot\nstorage イベント・書けない時の知らせ"]
  subgraph page["src/pages/MyDashboard.jsx（入口）"]
    F["部品の枠 MyPartFrame\n（題・詳しく・↑↓×）"]
    E["部品ごとの入口 My*Part\n取りの hook はここだけ"]
  end
  V["今ある見せ方の部品\n（props で受ける形に直した物）"]
  L --> H --> page
  P --> page
  E --> V
```

- 名は `indicator-parts/plan.md` §7 に合わせる（`indicatorLayout.js`・`useIndicatorLayout.js`）。scene を引数にし、後でレース詳細の「自分の出走表」（scene `race`）も同じ物を使う。2つ目の保存の仕組みを作らない
- `myParts.js` は `indicatorCards.js`（plan §7、まだ無い）と別に置く。/my の部品は指標の並び（indicators）でなく1つの節を指すため。card の id の名前空間は共通（`racer.*`・`venue.*`・`race.*`・`my.*`）にし、後で寄せられるようにする
- pure は pure しか読まない（`verify-pure-imports.js`）。part の表に React の部品は入れず、`card id → 部品` の対応は `src/components/my/partComponents.js` に置く

## 2. 保存（useIndicatorLayout）

- `useFavorites.js` と同じ形（1つの購読・同じ値の間は同じ snapshot を返す・`storage` イベント・`typeof window` で守る）
- `getServerSnapshot` は `{ status: "unread" }`。描く側は unread で骨組みを出す。SSR を入れても初回の描画が同じになる
- 返す値: `{ status: "unread"|"default"|"saved"|"empty"|"newer"|"broken", items, add, remove, move }`。`add` 等は押した時に読み直してから書く（古い描画の値で書かない、useFavorites の `saveToggle` と同じ）
- 書けない（プライベートモード等の例外）は "save_failed" を返し、呼び手が Toast で「この端末では保存できない」を出す。握りつぶさない
- `visit_day` の `my_holder` は `src/pure/visitDays.js` の `favHolder` と同じ形の純関数 `myHolder(raw)` を足して `trackVisitDay` から呼ぶ

## 3. 部品を /my に移す時の直し方

| 部品 | 今 | 直し |
|---|---|---|
| `FavoriteRunsSection` | 中で `useFavorites`・`getPredictions(今日, light)`・`useFavoriteRunStats` を呼ぶ。ページが直接描く節の最上位なので §13 の入口に当たる | そのまま /my が直接描く（入口として） |
| `UpcomingDeadlineRaces` | `venuesData`・`nowHHMM` を props で受ける | そのまま。取りは /my の入口で `VenueGridPage` と同じ取り方 |
| `TodayInCaution` | `day` を props で受ける（取りは `MorningDataDigest`） | /my の入口で同じ取り方をして渡す |
| `RacerConditionStats` | `history` を props で受ける（取りと絞りは `RacerPerformanceStats` の `vcHistoryAll`） | 入口 `MyRacerCourseStatsPart` が同じ取りと絞りをする。絞りの関数が部品の中にあれば pure へ移す（T4） |
| `VenueCourseTable` | `rows` を props で受ける（作るのは `VenueCharacteristicsCard`） | 入口が同じ rows を作る。作り方が部品の中にあれば pure へ移す（T4） |

- 今日のレースは `FavoriteRunsSection`・締切が近い・留めたレースが読む。`getPredictions` が `withCache` で同じ日を1回にまとめるかを T3 で確かめ、まとめないなら /my の入口で1回取って渡す
- 元のページと /my で同じ値になることを E2E で照らす（同じ選手・会場の値の字が同じ）

## 4. 計測

- `trackEvent` を通す（予約名を止める）。`my_open` は `useEffect` で1表示1回。`my_entry` は遷移の `location.state.myEntry`（ボタンが渡す）、無ければ `direct`
- `deep_link_click` は部品の枠の「詳しく →」と部品の中のリンクで送る（`link_source: "my_part"`、`part_type`）
- GA4 のカスタムディメンションの登録（`my_parts_count`・`my_entry`・`part_type`・`my_holder`）はオーナー。公開（機能フラグを上げる PR）の2日以上前

## 5. 出し方（機能フラグ）

- `MY_DASHBOARD_PUBLIC = false` と preview のキー `boatai-user:my-preview`（`?my=1`）を `featureFlags.js` に足す（今の `isInCautionEnabled` と同じ形）。false の間は /my は開けるが入口を出さない（ヘッダ・各ページのボタン・トップのリンク）
- 公開は、T1〜T5 が入り、GA4 の登録から2日たった後に、フラグを true にする PR（T6）

## 6. 試験（CI が呼ぶ所）

- `scripts/maintenance/verify-my-layout.js`: parse・normalize・add・remove・move・prune の純関数。保存が無い・壊れた JSON・知らない card・新しい version・空の items・上限12・同じ主語の重複・過ぎたレース
- `e2e/my-dashboard.spec.js`: 既定の3つ・足す・外す・並べ替え・再読みで残る・壊れた保存で既定・別タブで変わる（storage）・☆0で案内・部品1つの失敗で他が出る・`my_open` 等が送られる（`window.gtag` を差し替えて引数を照らす）
- `e2e/layout/my-dashboard-layout.spec.js`: 375/768/1024/1440/1920px、部品0・3・12個。375px のヘッダが1行に収まる
- 録画に無い出所は本番へ素通しするので、/my の E2E は録画の撮り直しを頼む

## 7. 300行5ファイルの見積もり（目安、根拠なし）

tasks.md の6本に分ける。どれも試験を除いて300行以内の見込み。超える時は部品を1つずつに分ける。

## 8. 次に指摘されそうな点

- `racer.courseStats`・`venue.courseFirstRate` の元の部品の取り方を読んでいない。T4 の前に読み、直しが大きければ最初の版から外す
- 効きの見方（spec §6）は熱心な人ほど足すので、前後の比べでも偏りが残る。比べる相手（足していない人の同じ期間の変化）を measurement-planner と決める
- C（合言葉）の時に「後に保存した方を正」で足りるか（2台で別に編集した時）は未決
