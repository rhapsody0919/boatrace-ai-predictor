# /my 自分で並べるダッシュボード（spec）

- 状態: 案（2026-12-01）。モックのオーナー承認の前。実装は承認の後（tasks.md）
- 発端: 指標の部品化の段2（`../indicator-parts/plan.md` §9）。2026-11-30 に SEO・計測・設計の3役が「/my を SSR（BOA-1727）より先に」で一致、オーナーが 2026-12-01 に着手を決めた
- 保存の段: A ブラウザに保存 → C 合言葉 → D ログイン（オーナー 2026-11-23）。この版は A だけ
- 材料: ファンパネル `fan-panel.md`、部品の作り方 `../indicator-parts/plan.md` §13、☆の保存 `../gs04-favorites/spec.md`

## 1. 目的と、言われた案が最短か

- 目的: 再訪と1訪問のページ数を増やす（月間100万PV の再訪の側）。/my は検索の入口にしない（noindex）。効きの大きさは未検証で、§6 の計測で確かめる
- 最短か: 新しい部品は作らず、今ある部品（トップ・/today・選手・会場のページの節）を props で受ける形に直して並べるだけにする。並べ方の保存は `indicator-parts/plan.md` §4 の形（`boatai-user:layout:<scene>`）をそのまま scene `my` で使い、2つ目の保存の形を作らない
- 同じ原因で直すべき物: /my に移す部品のうち描画の中で取る・`localStorage` を読む物（§13 違反）。移す部品だけ直す

## 2. 最初の版の部品（7種）

| part（card の id） | 中身 | 主語 | 元の部品（props で受ける形へ） | 断り |
|---|---|---|---|---|
| `my.favoriteRuns` | ☆選手の今日の出走（締切順・今節の着順） | ☆の全員 | `FavoriteRunsSection` | ― |
| `my.upcomingDeadline` | 締切が近いレース | 今日 | `UpcomingDeadlineRaces` | ― |
| `my.todayInCaution` | 今日のイン崩れ注意度（帯ごと） | 今日 | `TodayInCaution`（/today） | `inCaution.disclaimer` |
| `my.favoriteVenuesToday` | ☆会場の今日の開催・次の R と締切 | ☆の会場の全部 | `FavoritesFallback` の会場の行 | ― |
| `racer.courseStats` | 選手のコース別成績 | 選手1人（☆から） | `RacerConditionStats`（要確認、tasks T4） | ― |
| `venue.courseFirstRate` | 会場の進入コース別1着率 | 会場1つ（☆から） | `VenueCourseTable`（要確認、tasks T4） | ― |
| `race.pins` | 留めたレース（締切・展示の有無・結果） | レース最大10 | 新規（行は `UpcomingDeadlineRaces` の行を使う） | ― |

- 既定（保存が無い・読めない人）: `my.favoriteRuns` → `my.upcomingDeadline` → `my.todayInCaution`。Safari の約7日の削除（WebKit 2020 の公表、今の版は未確認）で消えた人もここに来る。消えた人と初めての人は区別しない（区別する手が無い）
- 置かない物: 出走表（6艇の表）・印・買い目・AI の順位・オッズ。出走表はレース詳細の「自分の出走表」（plan.md §5）で答える
- 部品は12個まで（目安、根拠なし）。同じ part と同じ主語は1つまで

## 3. 並べ方の形（1つに決める。C・D でもこの JSON をそのまま預ける）

```json
{ "version": 1, "scene": "my",
  "items": [ { "card": "my.favoriteRuns" },
             { "card": "racer.courseStats", "params": { "racerId": 4320 } },
             { "card": "race.pins", "params": { "raceIds": ["2026-12-01-12-07"] } } ] }
```

- キー `boatai-user:layout:my`。`boatai:` は使わない（キャッシュの全削除で消える、BOA-665）。版は本文の `version` だけ
- 端末に固有の値（時刻・端末名）を入れない。C の合言葉・D のログインでは、この JSON を1つの塊として預け、合わせる時は「後に保存した方」を正にする（C・D の設計で決め直す）
- `params` は part ごとの形を `src/pure/myParts.js` が持ち、読む時に検める。`raceId` の形は今のレース詳細の URL の id と同じ（tasks T1 で確かめる）
- 読み書きの決まりは `indicator-parts/plan.md` §4 の「保存の決まり」をそのまま使う（読んだ時に書き戻さない・知らない card はそれだけ描かない・新しい `version` は既定で描き編集させない・壊れた JSON は既定・別タブは storage イベント）
- 足した: 全部の items を外した保存（`items: []`）は空の状態（screens.md）で、既定には戻さない（ユーザーが選んだ空）
- 留めたレースは、レースの日付が JST の今日より前なら描かない。保存からは次にユーザーが書いた時に落とす（読んだ時に書き戻さない決まりを守る）

## 4. 入口

| 場所 | 物 | 押した時 |
|---|---|---|
| ヘッダ（ja だけ） | 「マイ」のボタン（☰ の左） | /my を開く |
| 選手ページのコース別の節の見出し | 「＋マイに足す」（☆が無ければ☆も付ける） | `racer.courseStats` を足し、知らせ「マイに足した」＋「マイを開く」 |
| 会場ページのコース別の節の見出し | 同上 | `venue.courseFirstRate` を足す |
| レース詳細のタブの上 | 「マイに留める」 | `race.pins` の raceIds に足す（部品が無ければ部品ごと足す） |
| トップの「お気に入り選手の出走」の右上 | 「マイで並べる」 | /my を開く |

- 足した後にもう一度押すと外す（ボタンは「マイにあり」に変わる）。12個の上限では足さず知らせを出す（☆の上限と同じ Toast）
- 主語は☆から選ぶ: /my の「部品を足す」で選手・会場の部品を選ぶと☆の一覧が出る。☆が0なら「選手ページ・会場ページの☆から」への案内だけ（ファンパネル 3）。選手・会場のページから足す時は、☆が無ければ☆も付ける

## 5. i18n・断り・検索

- 新しいページは ja 専用（`TRANSLATED_PATHS` に足さない）。ヘッダのボタン・「マイに足す」も ja のときだけ出す。言語の接頭辞つきの /en/my 等は今の未翻訳のページと同じく ja へ移る
- `my.todayInCaution` の下に `inCaution.disclaimer`。ページの末に `home.aiIntro.ageNotice`（新しい案内のページの決まり）
- noindex（`useRobotsMeta(true)`）、サイトマップに入れない。/my の中身は端末ごとに違い、検索の入口にしない
- 呼び名（ヘッダの「マイ」・ページ題「マイ龍神」）は wording-editor を通す。オーナーが別の名を望めば替える

## 6. 計測（GA4。カスタムディメンションは公開の2日以上前にオーナーが登録）

| 事象 | いつ | 引数 |
|---|---|---|
| `my_open` | /my を開いた時（1表示1回） | `my_parts_count`: `0`/`1-2`/`3-5`/`6+`（既定で描いた時は `default`）、`my_entry`: `header`/`home_favorites`/`racer_add`/`venue_add`/`race_pin`/`direct` |
| `my_part_add` | 部品を足せた時（上限で足さなかった時は送らない） | `part_type`（card の id）、`my_entry`（足した場所: `my_page`/`racer_page`/`venue_page`/`race_page`） |
| `my_part_remove` | 部品を外した時 | `part_type` |
| `deep_link_click`（既存） | /my の部品の中のリンクを押した時 | `link_source`: `my_part`、`tab`（既存の意味のまま）、`part_type` |
| `visit_day`（既存） | その日の最初の来訪 | 足す: `my_holder`: `none`/`has`（保存があり items が1つ以上） |

- 登録するディメンション（範囲はイベント）: `my_parts_count`・`my_entry`・`part_type`・`my_holder`。`link_source` は登録済み
- 選手の登録番号・会場コード・raceId は送らない（GS04 と同じ理由）。予約名（`source` 等）は使わない（`trackEvent` が止める）
- 効きの見方: 同じ端末（GA4 の user_pseudo_id）で、初めて `my_part_add` した日の前の7日と後の7日の `visit_day.active_days_7d` とセッションあたりの page_view。`my_holder=has` と `none` の差は、もともと熱心な人が持つ偏りがあるので効きの証にしない
- 判定の目安（根拠なし）: 持った人の後の7日の active_days_7d の中央値が前より1日以上増えるか。公開から4週で読む。読みは measurement-planner

## 7. SSR への備え

- 描画の中で `localStorage` を読まない。保存は `useIndicatorLayout("my")`（`useSyncExternalStore`、`getServerSnapshot` は「まだ読んでいない」を返す）に寄せる。サーバーと初回の描画は骨組みだけを出し、読んだ後に既定か保存を描く
- 部品の取りは /my のページか部品の入口（ページが直接描く節の最上位、§13 の入口の定義）でだけ行い、見せ方の部品へは props で渡す

## 8. 出さないもの・決めないこと

- 出さない: 端末をまたぐ同期（C・D）・通知・人気の部品の順位・ほかの人の /my
- オーナーに残す: 呼び名（§5）、ヘッダにボタンを置くか（375px の幅。screens.md）
