# 選手の2年分の生の行から端末で数えている数字の棚卸し

<!-- inventory: what=getRacerScopedRaceStats（選手の730日の走）から端末で数えて画面に出す数字と切り口; key=画面の札×式の置き場; as-of=2026-12-18 -->

> 読み取りだけの調査（コードと SQL を読んだ。本番・画面は見ていない）。件数・所要は文書の値か「未検証」。設計は `db-draft.md`。
> 既存の近い文書: `docs/design/definition-unify/windows-inventory.md`（窓の観点の1行）、`docs/design/indicator-parts/inventory/`（指標台帳。未突合）。この題の棚卸しは無かった。

## 読みの実体
`src/services/racerQueries2.js` の `getRacerScopedRaceStats(racerId)`: 窓は `racerHistoryCutoff()`（見た時刻−730日、ブラウザの時刻。DB は 2025-12-02 からなので実質約12.5か月）。入力は常に**1選手の全走**で、会場・グレード・節・直近N走の絞りは全部ブラウザ側。キャッシュは選手単位（`racer-scoped-race-stats-v12-<id>`）。取り方は RPC `get_racer_scoped_race_rows`（203）が主、6表の生読みが落ち先。量（203 の注釈の文書値）: 1選手の中央は 217走、1ページ（6選手）は RPC で約 1/16 の行。**天候・風速・開催時間帯・モーターは行に無い**（波高は有る。天候・風は `getRacerRaceHistory` だけ）。

## 使い手（呼び出し点）
| # | 呼び出し点 | 選手 | 時機 |
|---|---|---|---|
| C1 | `basic-info/useBasicInfoData.js:196` | 6人 | 基本情報タブを開くと常に（`needsOwnAggregation: true` 固定） |
| C2 | `RaceWakuInfoTabData.jsx:74` | 6人 | 枠別情報タブ |
| C3 | `RaceBeforeInfoTabFetch.jsx:53` | 6人 | 直前情報タブ |
| C4 | `RaceMeetTab.jsx:69` | 選んだ1人 | 今節タブ |
| C5 | `hooks/useRacerRunRecords.js:19` | 6人 | データ出走表 |
| C6 | `my/MyRaceRecent10.jsx:48` | 6人 | /my のレースボード |
| C7 | `hooks/useFavoriteRunStats.js:28` | ☆の選手（同時3人） | トップの「お気に入り選手の出走」 |
| C8 | `hooks/useAiCopyText.js:208` | 6人 | AI コピーを作るときだけ |
| C9 | `hooks/useThinkingAssistData.js:229` | 1艇 | 思考アシストの深掘り |
| C10 | `pages/RacerProfileData.js:159` | 1人 | 選手ページ（前付け） |
| C11 | `racerQueries6.js:45` | 6人 | RPC `get_racer_front_taking_counts` が無いときの落ち先 |

各タブは `recordsBeforeRace`（表示中のレースより前、race_id の文字比較＝同じ日の先行レースを含む）で切る。「3か月・1か月」の起点は表示中のレースの日の 12:00 JST。

## 数字と切り口（集計で足りるか）
型の名前（T1〜T6）は `db-draft.md` の表の案。★は既存表と重なる（`db-draft.md` §既存表）。

| 画面の札（式の置き場） | 数字と切り口 | 行が要るか | 型 |
|---|---|---|---|
| 基本情報・棒（`basicInfoStats.js` の `filterRecords`・`computeRates`） | 勝率・2連対率・3連対率・平均ST・n。当地/全国×グレード（全/一般/SG・G1）×期間（今期・3か月・1か月・全窓） | 集計 | T1 |
| 基本情報・得意会場（`computeVenueRanking`） | 会場ごとの4指標（n≥5） | 集計 | T1 ★racer_venue_stats |
| 基本情報・条件別（`buildConditionRows`） | 全国・当地・一般戦・SG/G1・初日・最終日・波5cm以上（江戸川除く）・F持ち時・F無し時 | 集計 | T4 |
| 基本情報・直近10走（`getRecentRaces`→`RaceHistoryTable`） | 日付・会場・R・節・艇番・進入・展示・ST・着・決まり手・単勝配当 | **行** | P |
| 基本情報・推移の線（`trendSeries`） | 30走ごとの移動の2連対率・3連対率・平均ST（最大60点）と点ごとの吹き出し | **行**（最後の1点だけなら集計 ★racer_recent_form） | P |
| 枠別・今日の想定コース表（`buildTodayCourseRows`）・全コース表（`buildCourseGrid`）・6艇の当地行（`buildSixBoatLocalRows`） | 進入コース×{全窓・3か月・1か月・当地・一般戦・SG/G1}の1・2・3着率とn | 集計 | T1 |
| 枠別・開いた行の直近10走・6艇の直近10走（`getCourseRecentRuns`） | そのコース・条件の直近10走の着順の升 | **行** | P |
| 枠別・枠なり進入率（`computeWakuNariRate`） | 進入コースの分布と全国比（ポアソン二項、n<30 は few） | 集計 | T2 |
| 枠別・ST 考察（`computeStConsideration`） | 想定コースのn・安定率・出遅率・抜出回数・平均ST・F回数、同コース同級別の全国比、ST 分布7ビン | 集計（各走の `raceBestSt`・`innerMinSt` は6艇の ST から作る） | T3 ★racer_st_ranking |
| 枠別・ST 履歴・ST 推移（`RaceStHistoryTrend`） | そのコースの全走の ST 一覧、直近60走の折れ線 | **行** | P |
| 枠別・1号艇の被まくり・被差し（`Course1LossCard`） | 1コース全走のうち負けた決まり手の割合（n≥30） | 集計 | T5 |
| 枠別・2号艇の逃がし率（`buildNigashiBreakdown`）・データ出走表の逃げ率/逃がし率（`nigeRows.jsx`） | 逃げられた/逃げた割合 k/n | 集計 | T5 ★racer_course_technique_stats |
| 直前情報・展示1位勝率（`computeExhibitionTopRates`） | 展示が単独最速の走の1・2・3着率 | 集計 | T6 |
| 直前情報・この枠からの進入（`computeFrameEntryDistribution`）・AI コピー（`useAiCopyResearchRows`）・選手ページの前付け（`frontTaking.js`） | 同じ艇番の走の実進入分布・枠なり%・前づけ% | 集計 | T2 ★get_racer_front_taking_counts |
| 直前情報・今節の足の推移（`meetFormTrend.js`） | 今節の走の actualCourse を引くだけ（730日分は過剰） | 数走 | P |
| 今節・日別の走り表・前走の ST（`buildMeetResults`） | 今節の走の進入・展示・ST・着 | **行** | P |
| 今節・今節 ST の差（`buildMeetTrend`） | 今節の平均ST − 今節を除く全窓の通常ST | 今節側は行、通常値側は集計 | P＋T1 |
| /my・直近10走の升（`recentRunsBefore`） | レース前の直近10走の着順 | **行** | P |
| トップ☆・今節の着順（`buildMeetResults`） | 今節の走の着 | **行** | P |
| 思考アシスト深掘り（`predictionAssistDeepDive.js`） | 今節の走・今節前の5走（行）、そのコースの1着 k/n（集計） | 行＋集計 | P＋T1 |

型 P は「行を1ページずつ読む」物（`db-draft.md`）。

## 夜の表を使ってよい条件（使い手ごと。`db-draft.md` の「表を使ってよい条件」）
- 表＋B の足し差し（`race_date > data_until` のとき。過去のレースは今の道）: C1・C2・C3・C5・C8・C9 の `courseWins`・C11
- 行だけ: C4・C6・C7、今節 ST の差の今節側（通常値側は表から今節の分を引く）
- 表をそのまま使ってよい（レースに結び付かない）: C10

## 見つけた食い違い・疑問（直すのはこの設計の外）
1. 欠場の扱い: `computeRates`（`basicInfoStats.js:144`）は欠場の走を母数に入れ、コース別の表（`courseGridStats.js`）は `actualCourse` が null の欠場を自然に落とす（同じ画面で n が合わない）。`racer_recent_form`・`racer_st_ranking` は外す。
2. 平均ST が3定義: 基本情報の `avgSt`（出遅れを除く）、ST 考察の `avgSt`（`stForRank`、出遅れを含む）、`racer_st_ranking`（着欄が F/L/欠の走を除く）。
3. 窓が複数: 画面は730日・今期・90日・30日、表は直近30走、`racer_course_technique_stats` は全期間・90日・365日。
4. 古い注釈: `RaceBasicInfoTab.jsx:11-13`（公式値の条件が `period !== "official"` に変わっている）、`basicInfoStats.js:31-35`（今期の区分は `currentTermStart` がある）、`stConsideration.js:131-143`（窓「約296日」）。
5. 基本情報タブは公式値で済む既定でも6人ぶんの730日を読む（`needsOwnAggregation: true` 固定。元の「公式のときは取らない」設計は死んでいる）。
6. 数個の値のために全走を読む: 直前情報の今節の足の推移・AI コピーの進入・選手ページの前付け・`courseWins`。
7. `getRacerStRankingRows`・`getRacerRecentFormRows` の呼び手が src に無い（`racer_venue_stats`・`racer_course_stats` の読み手も見当たらない）。
8. `fetchRacerScopedRaceTables`（落ち先の6表の読み）は「203 が当たったら消す」と書いたまま残っている。
9. 天候・風・時間帯の切りは行に列が無く夜表にもできない。`race_conditions` は 2025-12 が12行・2026-01 が0行（波高・初日・最終日はその期間が欠測）。
10. `race_grade` は取得済みが約76%（2026-09-15 の確認。今は未検証）。グレードで絞る表には unknown の区分が要る。
11. 「レースより前」の切りが使い手で違う（各タブは文字比較で同日の先行レースを含む、トップ☆は最後のレースの後ろ）。
12. 窓の始点はブラウザの時刻（JST 0〜9時は1日前になる）。サーバの夜表の窓の端と1日ずれうる。
13. `getRacerRunsTables`（`get_racer_runs`）の呼び手は src に無い。
