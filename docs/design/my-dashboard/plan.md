# /my の作り方（plan）

## 1. 形

```mermaid
flowchart LR
  subgraph pure["src/pure（React なし・Node からも読める）"]
    L["indicatorLayout.js\nparseLayout・normalizeLayout\naddItem・removeItem・moveItem・pruneItem"]
    P["myParts.js\npart の表: 名のキー・params の検め・judgement・既定の4つ"]
  end
  H["src/hooks/useIndicatorLayout.js\nuseSyncExternalStore＋getServerSnapshot\nstorage イベント・書けない時の知らせ"]
  subgraph page["src/pages/MyDashboard.jsx（入口）"]
    F["部品の枠 MyPartFrame\n（⠿・題・詳しく・⋯）"]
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

- `useFavorites.js` と同じ形（1つの購読・同じ値の間は同じ snapshot・`storage` イベント・`typeof window` で守る）
- `getServerSnapshot` は `{ status: "unread" }`。今の SPA では使われない（初回から localStorage を読む）。E2E で骨組みは照らさない
- 返す値: `{ status: "default"|"saved"|"empty"|"newer"|"broken"（SSR では unread）, items（描く物だけ）, add, remove, move }`。`add` 等は押した時に生の保存を読み直し、生の items に書く（spec §3）
- 書けない時は "save_failed" を返し、呼び手が Toast（6000ms）で出す。容量の超過（QuotaExceeded）は「端末の保存がいっぱい」と分けて出す（データのキャッシュで埋まりうる、頻度は未確認）
- 外のページの「＋マイボードに足す」も同じ hook の `add` を使う（既定の4つ＋1つ・newer と broken は書かない、spec §4）
- 効きの記録（`boatai-user:my-effect`）は `src/pure/myEffect.js` の純関数（初めて足した日と前の値を残す・7日後に送るか決める）と、`trackVisitDay` の隣の1関数

## 3. 部品を /my に移す時の直し方

| 部品 | 今 | 直し |
|---|---|---|
| `FavoriteRunsSection` | 中で予測・会場・次の開催日を取り、失敗は null で隠す。自前の題・☆会場の行・代わりの表示・`today_row_click` を持つ | 入口 `MyFavoriteRunsPart` が取り、失敗は `InlineFetchError`。部品は「行だけ・題なし・計測の名を props で受ける」形を足す。`VenueGridPage` の非公開の取りの関数は hook へ切り出す |
| `FavoriteVenueChips` | export 済み。リンクの計測は `today_row_click` | 計測の名を props で受ける（/my では `my_part_click`） |
| `UpcomingDeadlineRaces` | `venuesData`・`nowHHMM`・`loading` を受ける。行0で null | 入口が `getRaces` で取って渡す。null は入口が「0件」の文に替える |
| `TodayInCaution` | `day` を受ける（取りは `MorningDataDigest` の `getMorningDigest`）。無い日は null | 入口が同じ取りをする。null は「0件」の文 |
| `RacerOfficialStats` の `CourseSection` | 非公開の関数。`summary`・`courseBaseline` を受ける。取りは `RacerProfile`（期別の成績と `useCourseWinRateNational`） | `CourseSection` を export し、入口が同じ取りをする。表が横に長いので2列の幅（約550px）に収まるかを T4 で見る |
| 分析の好調選手 | `RacerFormRankingChart` が中で `getTodaysRacerFormRanking(10)` を取り、見せ方は `FormRankingDiffBars` | 入口 `MyFormRankingPart` が同じ取りをして `FormRankingDiffBars` に渡す（伸びの上位5人だけ） |
| `VenueCourseTable` | `rows` を受ける。rows は静的なデータ `VENUE_SUMMARY_STATS` から pure の `venueCourseTableRows` | そのまま。取りは無い |

- 予測の取り（`getPredictions`）は `withCache` が同じ鍵の取りを1つにまとめる（確かめ済み）。締切が近いレースは `getRaces`（別の鍵）
- `race.pins` は今日の予測（light）の result・展示・中止を使う。キャッシュが30分なので、部品に「HH:MM 時点」と「更新」を置く（更新はその鍵だけ取り直す。作り方は T5c で決める）
- 選手名は☆が ID しか持たないので、入口で `getAllRacersLite` を1回取る。会場名は訳のキー
- 元のページと /my で同じ値になることを E2E で照らす

## 4. ドラッグ

- 並べ替えはいつでも部品ごとのドラッグ（spec の冒頭のオーナーの決定）。スマホは ⠿ の長押しで掴み、本体のスクロールと分ける。キーボードでも動かせること（Space と矢印）
- 作り方はライブラリ（dnd-kit 等）か自前の Pointer Events かを T3a の前に比べる（費用は無料。JS の重さとタッチの扱いで決め、重さは未検証）。新しい依存を足すなら PR 本文に理由を書く
- 落とした時に `move` を1回呼ぶ（生の items の位置を替える）。動かしている間は保存しない

## 5. 計測

- `trackEvent` を通す（予約名を止める）。`my_open` は `useEffect` で1表示1回。`my_entry` は `location.state.myEntry`、送った後に `navigate(".", { replace: true, state: null })`
- GA4 のカスタムディメンション（イベント範囲4つ・ユーザー範囲2つ、spec §6）の登録はオーナー。公開（T6）の2日以上前。my_effect の保存は Cookie に同意した後だけ（verify で固定）

## 6. 出し方

- 機能フラグは `MY_DASHBOARD_PUBLIC = false` の定数だけ（`readPreviewFlag` の形にしない。描画の中で localStorage を読むため）。false の間は入口（ヘッダ・各ページのボタン・トップのリンク）を出さず、/my は URL で直接開ける（noindex）
- 公開は、T1〜T5c が入り、GA4 の登録から2日たった後に、フラグを true にする PR（T6）

## 7. 試験（CI が呼ぶ所）

- `scripts/maintenance/verify-my-layout.js`: parse・normalize・add・remove・move・prune の純関数。保存が無い・壊れた JSON・知らない card・新しい version・空の items・上限12・同じ主語の重複・過ぎたレース
- `verify-my-layout.js` に足す: 知らない card を含む保存に足す・外す・並べ替えても残る。`verify-my-effect.js`: 前後の記録と送る日
- `e2e/my-dashboard.spec.js`: 既定の4つ・足す・外す・並べ替え・再読みで残る・壊れた保存で既定・別タブで変わる（storage）・☆0で案内・部品1つの失敗で他が出る・0件の文・`my_open` 等が送られる（`window.gtag` を差し替えて引数を照らす）
- ドラッグ: PC のマウスの掴みと落とし・スマホの幅で ⠿ の長押し・本体を押したままのスクロールでは動かない・キーボード（`e2e/my-dashboard.spec.js`）
- `e2e/layout/my-dashboard-layout.spec.js`: 375/768/1024/1440/1920px、部品0・3・12個。375px のヘッダが1行に収まる
- 録画に無い出所は本番へ素通しするので、/my の E2E は録画の撮り直しを頼む

## 8. 300行5ファイルの見積もり（目安、根拠なし）

tasks.md の9本に分ける（審査で T3・T5 が5ファイルを超える見込みと分かったため）。docs と src は混ぜない。

## 9. 次に指摘されそうな点

- `CourseSection` の表が2列の幅に収まらなければ、/my では1列ぶんの短い形（コース・出走・1着率・2連率）にする案をモックで出す
- 効きの見方（spec §6）は熱心な人ほど足すので、前後の比べでも偏りが残る。比べる相手（足していない人の同じ期間の変化）を measurement-planner と決める
- C（合言葉）の時に「後に保存した方を正」で足りるか（2台で別に編集した時）は未決
