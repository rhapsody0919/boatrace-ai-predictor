# /my マイボード（自分だけのダッシュボード、spec）

- 状態: 案（2026-12-01）。design-reviewer の審査（「直してから進める」P1 4件・P2 9件・P3 6件）を全部入れた。モックのオーナー承認の前。実装は承認の後（tasks.md）
- 発端: 指標の部品化の段2（`../indicator-parts/plan.md` §9）。2026-11-30 に SEO・計測・設計の3役が「/my を SSR（BOA-1727）より先に」で一致、オーナーが 2026-12-01 に着手を決めた
- 保存の段: A ブラウザに保存 → C 合言葉 → D ログイン（オーナー 2026-11-23）。この版は A だけ
- オーナーの決定（2026-12-01）: 訴求は「毎日見る情報が開いてすぐ1か所にある」、既定はだれにでも同じ4つ（材料はファンのタイプ別の疑問の一覧、別の PR の `fan-questions.md`）、並べ替えはいつでも部品ごとのドラッグ、呼び名はマイボード（wording-editor の推奨）
- 決まりの正: ADR-0108（並べ方の保存）。材料: ファンパネル `fan-panel.md`、部品の作り方 `../indicator-parts/plan.md` §13、☆の保存 `../gs04-favorites/spec.md`

## 1. 目的と、言われた案が最短か

- 目的: 再訪と1訪問のページ数を増やす（集客の目標の再訪の側。目標の数は非公開の置き場）。/my は検索の入口にしない（noindex）。効きの大きさは未検証で、§6 の計測で確かめる
- 最短か: 新しい見せ方の部品は作らず、今ある部品（トップ・/today・選手・会場のページの節）を props で受けて並べる。並べ方の保存は ADR-0108 の形を scene `my` で使い、2つ目の保存の形を作らない
- 同じ原因で直すべき物: /my に移す部品のうち、失敗を null で隠す・中で取る・自前の題を持つ物（plan §3）。移す部品だけ直す

## 2. 最初の版の部品（8種）

| part（card の id） | 中身 | 主語 | 元の部品 | 0件の時 |
|---|---|---|---|---|
| `my.favoriteRuns` | ☆選手の今日の出走の行だけ（締切順・今節の着順・成績の一言） | ☆の全員 | `FavoriteRunsSection`（題・☆会場の行・代わりの表示を出さない形で） | 「☆の選手は今日出ない」／☆0は「選手ページの☆を付けると出る」 |
| `my.favoriteVenuesToday` | お気に入り会場の今日の開催・次の R と締切 | ☆の会場の全部 | `FavoriteVenueChips` | 「お気に入り会場は今日開催なし」 |
| `my.formRanking` | 本日の好調選手（今日出る選手の全国勝率の、約90日前からの伸びの上位5人） | 今日 | 分析「本日の好調・不調選手ランキング」の `FormRankingDiffBars`（取りは `getTodaysRacerFormRanking`） | 「今日の好調選手はまだ出ていない」 |
| `my.upcomingDeadline` | 締切が近いレース | 今日 | `UpcomingDeadlineRaces` | 「今日の締切前のレースは終わった」 |
| `my.todayInCaution` | 今日のイン崩れ注意度（帯ごと）。断りは部品の中の物を使う | 今日 | `TodayInCaution`（/today） | 「今日の注意度はまだ無い」 |
| `racer.courseStats` | 選手の進入コース別成績（公式） | 選手1人（☆から） | `RacerOfficialStats` の `CourseSection` | ― |
| `venue.courseFirstRate` | 会場の進入コース別1着率（直近1年、全国の同じコースの印つき） | 会場1つ（☆から） | `VenueCourseTable`（静的なデータ、取り無し） | ― |
| `race.pins` | 留めたレース（締切・展示の有無・結果）。今日のレースだけ | レース最大10 | 新規（行は `UpcomingDeadlineRaces` の行を使う） | 「今日留めたレースは無い」 |

- ☆の会場は `my.favoriteVenuesToday` だけに出し、`my.favoriteRuns` には出さない（同じ行が2回出ないように）
- 既定（保存が無い・壊れた・新しい版の人）: `my.upcomingDeadline` → `my.todayInCaution` → `my.favoriteRuns`（☆0なら☆の付け方と今日の SG・G1）→ `my.formRanking`。既定を見るのは☆が0の人なので、☆の要らない部品を上に置く。Safari の約7日の削除（WebKit 2020 の公表、今の版は未確認）で消えた人もここに来る。消えた人と初めての人は区別しない（区別する手が無い）
- この表は今日のボード（どのレース・選手を見に行くか決める）の部品。選んだレースの6人の推移を並べるレースボード（/my の「レース」のタブ、scene `myRace`）は `race-board.md`（PR #3959、オーナー 2026-12-01）
- 置かない物: 印・買い目・AI の順位・オッズ
- 部品は12個まで（目安、根拠なし）。同じ part と同じ主語は1つまで

## 3. 並べ方の形（1つに決める。C・D でもこの JSON をそのまま預ける）

```json
{ "version": 1, "scene": "my",
  "items": [ { "card": "my.favoriteRuns" },
             { "card": "racer.courseStats", "params": { "racerId": 4320 } },
             { "card": "race.pins", "params": { "raceIds": ["2026-12-01-12-07"] } } ] }
```

- キー `boatai-user:layout:my`（ADR-0108 決定2。`boatai:` はキャッシュの全削除で消える）。版は本文の `version` だけ
- ADR-0108 への足し: items の `params`（部品の主語）。形は `src/pure/myParts.js` が part ごとに持ち、読む時に検める。raceId は `src/pure/raceId.js` の `parseRaceId` で検める。card の改名は ADR の `aliases` を `myParts.js` にも持つ
- 書く操作（足す・外す・並べ替え・過ぎたレースを落とす）は**保存の生の items** に行い、生の items を返す。知らない card は位置を保って残す（古い版で並べ替えても新しい版の部品を消さない）。上限12と重複は生の items で数える
- 読み書きの決まりは ADR-0108 決定2のまま（読んだ時に書き戻さない・新しい `version` と壊れた JSON は既定で描き編集させない・別タブは storage イベント）
- 足した決まり: 全部外した保存（`items: []`）と、知っている card が1つも無い保存は空の状態（screens §1）で描き、既定に戻さない
- 留めたレースは、レースの日付が JST の今日より前なら描かない。保存からは次にユーザーが書いた時に落とす
- 端末に固有の値を入れない。C・D ではこの JSON を1つの塊として預ける（合わせ方は C・D の設計で決める）

## 4. 入口

| 場所 | 物 | 押した時 |
|---|---|---|
| ヘッダ（ja だけ） | 「マイボード」のボタン（☰ の左。375px は絵だけ） | /my を開く |
| 選手ページの進入コース別の節の見出し | 「＋マイボードに足す」 | `racer.courseStats` を足す。知らせ「マイボードに足した」＋「マイボードを開く」 |
| 会場ページのコース別の節の見出し | 同上 | `venue.courseFirstRate` を足す |
| レース詳細のタブの上（今日のレースだけ） | 「マイボードに留める」（今日だけ置くので「足す」と分ける） | `race.pins` の raceIds に足す（部品が無ければ部品ごと） |
| トップの「お気に入り選手の出走」の右上 | 「マイボードで並べる」 | /my を開く |

- もう一度押すと外す（ボタンは「✓ マイボードに入っている」）。12個の上限では足さず「12個まで。1つ外すと足せる」
- 保存が無い人が外のページで足した時は、既定の4つ＋新しい1つで保存する（最初の1回で既定が消えないように）
- 保存が新しい版・壊れた時は、外のページのボタンを押せない形にし、押すと「/my を開いて直す」の知らせ（上書きしない）
- 主語は☆から選ぶ: /my の「部品を足す」で選手・会場の部品を選ぶと☆の一覧が出る。☆0なら「選手ページ・会場ページの☆から」への案内だけ。選手・会場のページから足す時は☆も付ける。☆が上限（30人）なら、マイボードにも足さずに☆の上限の知らせを出す。☆を書いた後にマイボードが書けなかった時は☆を戻す

## 5. i18n・断り・検索

- 新しいページは ja 専用（`TRANSLATED_PATHS` に足さない）。ヘッダのボタン・「＋マイボードに足す」も ja のときだけ。/en/my 等は今の未翻訳のページと同じく ja へ移る（`LocalizedLayout`）
- `my.todayInCaution` の断りは `TodayInCaution` の中の物（足さない）。ページの末に `home.aiIntro.ageNotice`（新しい案内のページの決まり）
- noindex（`useRobotsMeta(true)`）、サイトマップに入れない
- 呼び名: ヘッダ・外のボタンは「マイボード」、見出し「自分だけのダッシュボード」、副題「毎日見る情報を1か所に。開いてすぐ確かめられる」、小さい1行「この端末に保存。登録もログインも要らない」（wording-editor 2026-12-01）。「マイボード」は実装の前に `i18n-glossary.md` に足す（ja 専用と注記）
- 「いつも」は画面の禁止語（`verify-ui-wording.js`）。「長押し」は既存の凡例で別の意味なので、並べ替えは持ち手（≡）を示して書く（screens §3）

## 6. 計測（GA4。カスタムディメンションは公開の2日以上前にオーナーが登録）

| 事象 | いつ | 引数 |
|---|---|---|
| `my_open` | /my を開いた時（1表示1回） | `my_parts_count`: `default`/`0`/`1-2`/`3-5`/`6+`、`my_entry` |
| `my_part_add` | 部品を足せた時（上限で足さなかった時は送らない） | `part_type`（card の id）、`my_entry` |
| `my_part_remove` | 部品を外した時 | `part_type` |
| `my_part_click` | 部品の「詳しく →」・中のリンクを押した時 | `part_type`、`link_kind`: `detail`/`inner` |
| `my_effect` | 初めて足した日から7日たった後の最初の来訪で1回 | `my_pre_active_7d`・`my_post_active_7d`（0〜7） |

- `my_entry` の値は1組: `header`/`home_favorites`/`racer_page`/`venue_page`/`race_page`/`my_page`/`direct`。遷移の state で渡し、`my_open` を送ったら state を消す（再読み・戻るで重ねない）
- 効きの見方: 今の取り（GA4 Data API の集計）では端末ごとの前後を作れないので、端末の中で作る。初めて足した日に、その時の `active_days_7d` を `boatai-user:my-effect` に残し、7日後以降に前と後を `my_effect` で1回送る。集計の API で前後の分布を比べられる
- 判定の目安（根拠なし）: 後の active_days_7d の中央値が前より1日以上増えるか。公開から4週で measurement-planner が読む。熱心な人ほど足す偏りがあるので、比べる相手は measurement-planner と決める
- 登録するディメンション（範囲はイベント）: `my_parts_count`・`my_entry`・`part_type`・`link_kind`・`my_pre_active_7d`・`my_post_active_7d`
- `visit_day` は変えない（引数のキーを verify が固定している）。`deep_link_click` も使わない（`tab` の意味が合わず、`link_source` の登録は記録が無い）。選手の登録番号・会場コード・raceId は送らない

## 7. SSR への備え

- 描画の中で `localStorage` を読まない。保存は `useIndicatorLayout("my")`（`useSyncExternalStore`、`getServerSnapshot` は「まだ読んでいない」）に寄せる。今の SPA（`createRoot`）では使われず、SSR を入れた時に骨組みが出る
- 部品の取りは部品の入口（ページが直接描く節の最上位、§13 の入口の定義）でだけ行い、見せ方の部品へは props で渡す

## 8. 出さないもの・決めないこと

- 出さない: 端末をまたぐ同期（C・D）・通知・人気の部品の順位・ほかの人の /my・明日のレースを留めること
- オーナーに残す: ヘッダにボタンを置くか（375px の幅。モックでは1行に収まった）
