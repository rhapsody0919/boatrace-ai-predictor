# 共通ロジックの索引

**このファイルは `scripts/maintenance/generate-lib-index.js` が生成する。手で編集しない。PRにも含めない。**
masterへのマージ後に `regenerate-generated-docs.yml` が作り直してコミットする（ADR-0078）。

## 使い方

新しいヘルパー・ユーティリティを書く前にここを引く。
同じ問題を解く関数が既にある場合が多く、実測では「既存実装を知らずに再実装した」
fixが2026-08-15以降で26件あった（うち何件かは同一ファイル内に既にあった）。

名前で当たりをつけてファイルを開く、という使い方を想定している。
関数ごとの引数・戻り値はソースのJSDocを見ること。

## src/pure — 画面とスクリプトが共有する純関数

鍵・DB・送信に触れない純関数だけ。根の外の import・ES の組み込みの外のグローバルは verify-pure-imports.js が落とす（docs/design/codex-direct-pr/design.md §4.2）。

| ファイル | 役割 | 主なexport |
| --- | --- | --- |
| `src/pure/addSheetDraft.js` | ＋パネルの板の下書き（足す予定 add・外す予定 removed・並べ替え order）。決定までは保存に書かない（MyAddSheet.jsx）。 | analyzeDraft, setItems, toggleSetDraft, draftSummary, EMPTY_DRAFT ほか3件 |
| `src/pure/aiCopyOddsText.js` | AI用にコピーの買い目の相談に添えるオッズの節（オーナー 2026-12-13: 予算と均等払戻を AI に計算させるのに要る）。 | buildAiCopyOddsSection, AI_COPY_ODDS_SOURCE |
| `src/pure/aiPredictionAlertShort.js` | /ai-prediction「今日のアラート」の短い一覧（モックの「3件＋一覧へのリンク」、窓口 2026-12-21）。 | shortAlerts |
| `src/pure/aiPredictionFavList.js` | /ai-prediction の「昨日の本命の着順（全レース）」の行を作る（純関数）。 | isCountedResult, favRows, rankTally |
| `src/pure/aiPredictionLive.js` | /ai-prediction の「公開後の実績」の材料。設計: docs/design/ai-prediction-page/spec.md §4・「案Bの承認… | wilson95, pastPeriodText, pastRates, liveBands, liveSummary ほか4件 |
| `src/pure/aiPredictionPage.js` | /ai-prediction（AI予想の仕組みと成績）の固定の節の材料。設計: docs/design/ai-prediction-page/spec.md | backtestRows, bandRangeTexts, limitWinVsOneText, AI_PREDICTION_ENTRY, AI_PREDICTION_TITLE ほか6件 |
| `src/pure/aiPredictionPicksView.js` | /ai-prediction の「当たった割合」の表の材料（outer_alert_daily.picks の日ごとの件数を足し、行を作る）。 | picksView, MIN_N, pctOf |
| `src/pure/aiPredictionTodayFocus.js` | /ai-prediction の「今日の注目」: AI予想タブで1着の見込みが高いレースの上位N件（承認モック 12/18 の「今日の注目」）。 | focusPicks |
| `src/pure/aiTabPicks.js` | AI予想タブの朝の見込みが、実際にどのくらい当たったかの日ごとの件数（outer_alert_daily.picks。docs/design/ai-predic… | emptyPicks, binOf, picksOfDay, sumPicks, PICKS_VERSION ほか2件 |
| `src/pure/allVenuesBoard.js` | 全国・全場の表（/winning-technique のタブ、候補④。docs/design/wt-all-venues-board/spec.md）の集計。 | buildOutcomeBoard, buildTechniqueBoard |
| `src/pure/analogyAggregate.js` | アナロジー・ファインダー v16 の類似レース・展開シナリオの集計（BOA-271 spec FR-B・FR-C）。純粋関数。 | sliderSteps, defaultStepIndex, normalizeNeighbor, similarSlice, aggregateNeighbors ほか22件 |
| `src/pure/articleHeadings.js` | 記事の目次（h2・h3 の段・字・id）を、本文の Markdown を描く途中の木から作る。DOM を読まないので、最初の描画（サーバーで描く HTML も）… | rehypeTocHeadings, plainArticle |
| `src/pure/articlePreload.js` | 直に開いた画面の塊を先読みする。記事を直に開いた時、markdown の描画の塊を本体の JS と同時に取り始める（index.html の head に入れる… | articleHrefs, pageHrefs, racePredictionsHref, startEarlyFetch, takeEarlyFetch ほか6件 |
| `src/pure/basicInfoStats.js` | basicInfoStats - 「基本情報」タブ（BOA-306）のクライアント側集計ユーティリティ | currentTermStart, previousTermRange, recordsBeforeRace, filterRecords, computeRates ほか14件 |
| `src/pure/basicInfoStatsPeriodMeet.js` | — | periodDiffShownFrom, periodDiff, periodsEndedBefore, officialPeriodOf, pickPeriodStats ほか10件 |
| `src/pure/bestOf.js` | 6艇を並べた値の中で、レース内の最良の艇番を返す（docs/design/race-detail-ui-unify spec R1）。 | bestOf |
| `src/pure/blogChartAnswers.js` | ブログの図の契約の検査のうち、答えの文（description）の数字の照合。 | checkAnswers |
| `src/pure/blogChartChecks.js` | ブログの図の契約の検査の部品（src/utils/blogChartContract.js の validateBlogChart が使う）。 | localize, createChecker, isObj, show |
| `src/pure/blogChartSections.js` | ブログの図の契約の検査のうち、軸・行・切り替え・出典・中身（view・札・系列）の節。 | checkAxes, checkRows, checkSwitch, checkSource, checkViews |
| `src/pure/blogListFilter.js` | ブログ一覧の絞り込み（分類と、記事を探す欄の語）。画面に依らない純関数。 | filterBlogPosts, countCategories |
| `src/pure/cacheTtl.js` | — | cacheTtlMs, CACHE_TTL, TODAY_CACHE_TTL, PAST_RACE_CACHE_TTL |
| `src/pure/chunkReload.js` | 画面の塊が取れなかった時（配備で古い塊が消えた等）に、ページを読み直すかを決める純関数。 | CHUNK_RELOAD_KEY, CHUNK_RELOAD_GUARD_MS, shouldReloadForChunk |
| `src/pure/clientKey.js` | ブラウザごとの匿名の識別番号（乱数の uuid v4）。個人と結びつけず、匿名の声の重複除外と連投の制限だけに使う | newUuidV4, readOrCreateClientKey |
| `src/pure/compareBaseline.js` | 数字に「基準との比べ」「6艇の中の比べ」を付けるための判定（意味づけ、2026-11-26 オーナー承認）。 | judgeRateVsBaseline, judgeMeanVsBaseline, toneOf, rankTiers, Z_LINE ほか1件 |
| `src/pure/courseGridStats.js` | — | buildCourseGrid, getCourseRecentRuns, buildTodayCourseRows, allPeriodRange, termRowRange ほか6件 |
| `src/pure/courseKimarite.js` | コース別の決まり手の6艇の表（枠別情報タブ）の集計。純関数。 | orderByCourse, periodRecords, countCourse, nationalRate, judgeCell ほか5件 |
| `src/pure/dataFormat.js` | 表とグラフの数字の書き方（docs/reference/design-system.md「表とグラフ」決まり5・6、 | EMPTY, SMALL_SAMPLE_N, fixed, formatWinRate, rateParts ほか5件 |
| `src/pure/dateResultsList.js` | 開催日の全場の結果・配当の一覧（/races/:date）の行を、その日の予想データ（getPredictions の races）から組む純関数。 | buildDateResultsList, hasAnyResult, RESULT_ROW |
| `src/pure/dayEntrantStats.js` | 今日出走する選手の勝率の分布（基本情報タブの勝率バーに「今日の真ん中」の線を引く、意味づけ 2026-11-28）。 | collectDayEntrantValues, dayDistribution, withDayScale, DAY_MIN_RACERS |
| `src/pure/digestResultJudge.js` | /today の紹介の行に、確定した結果を足すための判定（docs/design/today-results/design.md §2〜§4）。 | resultOf, judgeDigestRow, tallyJudged, NIGE_TECHNIQUE, MAKURI_TECHNIQUE |
| `src/pure/endLabelLayout.js` | 推移の図の右端の札（系列の名と最後の値）を縦に並べる。図の種類によらず共通（推移の図の共通の凡例、2026-12-01）。 | endLabelLayout |
| `src/pure/exhibitionCourse.js` | 展示進入（スタート展示で入ったコース）から、艇ごとの「今日のコース」を決める。純関数。 | todayCourseOf, movedBoatsOf, withoutAbsentExhibitionSt |
| `src/pure/exhibitionGapToFastest.js` | 展示の行（展示タイム・一周・半周ラップ・まわり足）の各艇の「一番速い艇との差」。 | exhibitionGapToFastest, formatGapToFastest |
| `src/pure/exhibitionMeetPoints.js` | モーターの展示タイムの推移を節ごとの平均の点にまとめる（R-141・T-13、オーナー 2026-12-07「節の平均」）。 | exhibitionMeetPoints |
| `src/pure/exhibitionReliability.js` | 「展示と本番の合い方」の集計（オーナー 2026-12-16、docs/design/racer-exhibition-reliability/）。 | exhibitionRanksOfRace, tierRatesOf, stGapOf, reliabilityViewOf, MIN_RUNS_TOTAL ほか1件 |
| `src/pure/exhibitionStory.js` | 展示後の画面の「項目名と値」を選ぶ型（純粋関数）。字は exhibitionStoryJa.js。文で説明せず、出走表・直前情報と同じ形にする。 | storyBoats, exhibitionStory, calcRow, liveRecordRows, alertMarks ほか2件 |
| `src/pure/exhibitionStoryInput.js` | 画面が持つ取得の結果を exhibitionStory.js の input にする（純粋関数）。 | weatherOfLive, weatherOfRace, meetRanksOf, exhibitionNotice, storyInput ほか1件 |
| `src/pure/exhibitionStoryJa.js` | exhibitionStory.js の { key, params } を日本語の字にする。画面を4言語にするときは訳（common.json）へ移す。 | mark, rankText, TEXT, say |
| `src/pure/favoriteRuns.js` | お気に入り選手の出走と、出走が無いときの会場表示（GS04-5）。 | venuesFromPredictions, venuesFromTodayRaces, buildFavoriteRuns, statLineOf, buildFavoritesFallback ほか6件 |
| `src/pure/favorites.js` | キャッシュの全削除で消さない端末内のユーザー保存。 | parseFavorites, serializeFavorites, toggleRacer, toggleVenue, FAVORITES_KEY ほか1件 |
| `src/pure/featuredRacePick.js` | /today「今日の注目レース」の選び方（オーナー承認 2026-12-19: 1号艇がいちばん崩れやすいレース）。 | pickStormRace, stormFeaturedRow, showsFeaturedReason, featuredRowOf |
| `src/pure/fetchOnEnter.js` | 部品の「画面に入ったら取る」の判定（React・ブラウザに依らない純関数。見張り本体は src/hooks/useFetchOnEnter.js）。 | hasEntered, ENTER_ROOT_MARGIN |
| `src/pure/finishPosition.js` | レース内順位の判定（純関数）。 | finishPositionOf |
| `src/pure/grandPrixPeriodTrend.js` | グランプリの特集（/grandprix）の、出場18人の公式の期ごとの成績の推移（オーナー 2026-12-01「特集に足す」）。 | grandPrixPeriodTrend, countUpDown, stackLabels, GP_TREND_METRICS |
| `src/pure/grandPrixPhase.js` | グランプリの特集（/grandprix）の日数の帯と金額の書き方（BOA-1724）。日付は JST の暦の日（YYYY-MM-DD）で数える。 | grandPrixPhase, formatYenMan |
| `src/pure/grandPrixToday.js` | グランプリの開催中の「今日のグランプリ」（/grandprix、オーナー承認のモック 2026-12-04）。 | stageLabelOfDay, groupLabelOf, grandPrixTodayOf, grandPrixTodayLine, grandPrixVenueLine ほか3件 |
| `src/pure/grandPrixWins.js` | グランプリの特集の「出場18人のこの1年の優勝」（オーナー 2026-12-04、X の機能紹介の題材）の組み立て（純関数）。 | winsPeriodOf, isFinalStage, grandPrixWinsOf |
| `src/pure/harville.js` | — | normalizeProbs, impliedProbsFromOdds, condSecond, condThird, exactaProb ほか6件 |
| `src/pure/hitJudge.js` | 複勝的中判定（2着以内） | isPlaceHit, isShowHit |
| `src/pure/homeAiTabGuide.js` | — | HOME_AI_TAB_GUIDE, HOME_AI_TAB_FAQ, HOME_AI_TAB_TIE |
| `src/pure/homeDataGuide.js` | — | HOME_DATA_GUIDE |
| `src/pure/homeDataSource.js` | — | HOME_DATA_SOURCE |
| `src/pure/homeStepsTitle.js` | — | HOME_STEPS_TITLE |
| `src/pure/inCautionMetrics.js` | /accuracy のイン崩れ注意度の実績で見せる2つの値（オーナー 2026-11-30）: 1号艇の1着率と3着外の率（4着以下。 | metricCount, metricRate, metricInterval, placeBreakdown, defaultTab ほか3件 |
| `src/pure/indicatorBeforeRace.js` | 指標の定義: 大分類「直前（展示・気象・調整）」（ADR-0108、設計 docs/design/indicator-parts/plan.md §3、族は c… | BEFORE_RACE_INDICATORS |
| `src/pure/indicatorLayout.js` | 画面の並べ方の保存（ADR-0108 決定2、docs/design/my-dashboard/spec.md §3）。 | layoutKey, parseLayout, serializeLayout, itemKey, normalizeLayout ほか5件 |
| `src/pure/indicatorMotor.js` | 指標の定義: 大分類「機力（モーター・ボート）」（ADR-0108、設計 docs/design/indicator-parts/plan.md §3、族は c… | motorRateSource, allMotorOfficial, mixedMotorSources, MOTOR_INDICATORS |
| `src/pure/indicatorRacerPower.js` | 指標の定義: 大分類「選手の力」（ADR-0108、設計 docs/design/indicator-parts/plan.md §3、族は catalog.m… | RACER_POWER_INDICATORS |
| `src/pure/indicatorRegistry.js` | 指標の登録簿（ADR-0108）。指標の定義の正はここに並ぶ定義だけ。 | bestOfIndicator, formatIndicatorParts, INDICATORS, ALIASES, getIndicator |
| `src/pure/indicatorStart.js` | 指標の定義: 大分類「スタート」（ADR-0108、設計 docs/design/indicator-parts/plan.md §3、族は catalog.m… | START_INDICATORS |
| `src/pure/internalDevice.js` | — | readInternalDevice, INTERNAL_DEVICE_KEY, INTERNAL_TRAFFIC_TYPE |
| `src/pure/jointMeetSeries.js` | 同じ節に格の違う2つの開催が同居する「併催」を、選手の組に分ける（純関数、G3 の点検 V-61、2026-11-26）。 | jointMeetSeriesOf, jointViewForRace, JOINT_FINAL_SLOTS |
| `src/pure/jstDate.js` | — | getJSTNow, getDaysAgoJST, splitJstDate, formatDate |
| `src/pure/laneTechniqueAcrossVenues.js` | 決まり手タブの「枠を選んで24会場を並べる」一覧の計算（会場1つの棒と同じ数字を、会場を行にして並べ直す）。 | laneTechniqueRows, topTechnique, sortLaneRows |
| `src/pure/latestVenueCondition.js` | 会場×日の直前情報（race_conditions）のうち、最後に観測した物を選ぶ（会場の特徴のレーン、オーナー承認 2026-12-05）。 | latestVenueCondition |
| `src/pure/layoutBatch.js` | ＋パネルの「決定」（design.md §3、my-parts-expand-2026-12-17）。板の中の下書き（外す鍵・足す item）を1回で並びに当て… | applyBatch |
| `src/pure/layoutGrid.js` | 格子の px とマスを行き来する（PC の 12列×1段 40px。ADR-0108 の追記 2026-12-17）。 | gridMetrics, pastDragStart, snapMove, snapResize, pxBox ほか2件 |
| `src/pure/layoutMove.js` | 部品を動かす・大きさを変える（PC の格子 12列×40px。ADR-0108 の追記 2026-12-17）。 | moveTo, resizeTo |
| `src/pure/layoutPos.js` | 部品の置き場（PC の格子の x・y・幅・高さ。ADR-0108 の追記 2026-12-17、オーナー「Datadog と同じ、好きな位置に置ける形」）。 | rowsToH, posOf, hasNewerPos, compact, resolvePositions ほか11件 |
| `src/pure/layoutRepack.js` | — | repackByOrder |
| `src/pure/layoutSize.js` | 部品の大きさ（PC の格子で、幅 span × 高さ rows 段。オーナー 2026-12-16 案1.5）。 | sizeOf, setItemSize, SPAN_MAX, SPAN_TRACKS, DEFAULT_TRACKS ほか1件 |
| `src/pure/layoutView.js` | 部品の切り替えの選び（枠別・コース別の指標、オッズの券種、期別の推移の指標。design.md §6）。 | viewOf, setItemView |
| `src/pure/lgbmTreeEval.js` | LightGBM の `Booster.dump_model()` の JSON を評価する純粋関数（木の変換 compileModel と生スコアの推論 pr… | compileModel, decision, predictRaw, nodeCount |
| `src/pure/localVsNational.js` | 出走表の当地勝率の下に出す、本人の全国勝率との差（意味づけ）。 | localVsNational |
| `src/pure/localePreload.js` | /en/ 等を直に開いた時、訳の塊を本体の JS と同時に取り始める（index.html の head に入れる script）。 | preloadHref, localeChunks, localePreloadTags |
| `src/pure/localizePath.js` | 対応言語の唯一の情報源 | parseLangFromPath, localizePath, SUPPORTED_LANGUAGES, DEFAULT_LANGUAGE |
| `src/pure/meetCompareSideRows.js` | RaceMeetTab 比較表の注記（RaceMeetTabCompareSide.jsx）の人数の行の文言を作る純関数（副作用なし）。 | countLineText |
| `src/pure/meetExclusion.js` | 今節の順位の対象から外す選手と、その理由（途中帰郷・賞典除外）の判定（純関数）。 | meetExclusionsOf |
| `src/pure/meetGrouping.js` | race_id昇順ソート済みの配列を受け取り、末尾（最新）から遡って日付の間隔が | groupIntoCurrentMeet, groupIntoMeetBeforeRace |
| `src/pure/meetModel.js` | — | makeMeet |
| `src/pure/meetPageScope.js` | 節ページ（/venue/:venueCode/meet/:startDate、BOA-682）が対象にする節か。画面（src/utils/meetPageMod… | isOutOfScopeMeetTitle, MEET_PAGE_GRADES |
| `src/pure/meetRows.js` | 今節タブ（RaceMeetTab）の表の行の組み立て（純関数、副作用なし）。 | buildRankingModel, buildForecastRows, buildForecastModel |
| `src/pure/meetTrendRows.js` | RaceMeetTab の推移（6艇）の行と、選んだ1艇の走りの値を作る純関数（副作用なし）。 | rowsDateRange, stPeriodOf, buildTrendRowsRaw, buildTrendStats, buildSelectedModel ほか1件 |
| `src/pure/meetWinner.js` | 節の見出しの優勝者（決勝の1着）を選ぶ（G3 の点検の残4）。 | pickMeetWinner |
| `src/pure/modelAssert.js` | — | assertObject, assertInt, assertIntOrNull, assertText, parseIsoDate ほか1件 |
| `src/pure/motorChartView.js` | モーター調子（MotorConditionChart）の系列・列の整形（RA21、画面の部品から移した。振る舞いは変えない）。 | firstRateByDate, officialRateGapsOf, exhibitionChartDataOf, computeRateView, computeStatColumns ほか6件 |
| `src/pure/motorFinalMark.js` | モーター2連率の推移の図で、選んだ艇の節の点に付ける「優勝」「優出」の印の縦の位置（baseline の y）。 | finalMarkBaseline, valueOnLine, MARK_ABOVE, MARK_BELOW |
| `src/pure/motorFinishRates.js` | モーターの1着率・2連率・3連率を、走ごとの着順から集計する（BOA-1744 会場ページの今節のモーター、 | finishRates |
| `src/pure/motorGenerationForRace.js` | そのレースの日に有効だったモーター世代の開始日を選ぶ（BOA-1776）。 | motorGenerationStartForRace |
| `src/pure/motorGenerationTrend.js` | モーターの推移の線（今の世代＝会場の入れ替えの後だけ。オーナー 2026-11-25 承認のモック改訂2）。 | motorMeets, motorRateTrend, motorExhibitionTrend, motorExhibitionMeetTrend, motorMeetTip ほか4件 |
| `src/pure/motorModel.js` | — | makeMotorStat, makeMotorPretest |
| `src/pure/motorPostReplacementRuns.js` | — | maxRunsSinceGeneration, exceedsPostReplacementRuns, isVenueStatsBeforeGeneration, maskDrillVenueSnapshot |
| `src/pure/motorPowerSums.js` | 機力指数（BOA-265）を、RPC get_motor_power_sums の機ごとの和から出す（データのキャッシュ 段3、 | powerIndexFromSums, motorNumbersForSums |
| `src/pure/motorRateTrendView.js` | モーター調子の1基の率の推移の図（MotorRateTrendChart）の点と縦軸（オーナー 2026-12-01「案A で作り直す」、BOA-1743）。 | meetPoints, rateAxis, dotIndexes, monthTickIndexes |
| `src/pure/myArm.js` | ヘッダの「マイボード」の出し分け my_arm（docs/design/my-dashboard/spec.md §6 の (c)）の純関数。 | parseMyArm, assignMyArm, showMyHeader, myBoardLinkVisible, MY_ARM_KEY ほか1件 |
| `src/pure/myBeforePending.js` | /my の直前情報の部品が「まだ出ていない」かを決める（締切前に公式が出す情報。出たあとは何も足さない）。 | hasExhibitionTime, hasExhibitionCourse, isPastDeadline, officialBeforeInfoUrl |
| `src/pure/myEffect.js` | /my の効きの記録（docs/design/my-dashboard/spec.md §6 の my_effect_start・my_effect）の純関数。 | parseMyEffect, openMyEffect, addMyEffect, visitMyEffect, myUserOf ほか3件 |
| `src/pure/myEntryRows.js` | /my のレースボードの部品「出走表」で、ユーザーが選んだ行（オーナー 2026-12-15「出走表はmyの中でも何を入れるかを | selectedRowKeys, visibleEntryRows, setEntryRow, resetEntryRows, entryRowRanks ほか3件 |
| `src/pure/myMeetScoreState.js` | /my のレースボードの「今節の得点率と準優の目安」が、どの状態を出すかを決める（純関数、R3b の直し）。 | meetScoreState |
| `src/pure/myParts.js` | /my 今日のボード（scene `my`）の部品の表（docs/design/my-dashboard/spec.md §2・§3）。 | togglePinItems, toggleSubjectItems, MY_SCENE, PIN_LIMIT, MY_PARTS ほか8件 |
| `src/pure/myRaceBeforeRows.js` | /my のレースボード「直前情報」部品の行を作る純関数（docs/design/my-dashboard/race-board.md §3 `myRace.be… | buildBeforeRows |
| `src/pure/myRaceParts.js` | /my のレースボード（scene `myRace`）の部品の表（docs/design/my-dashboard/race-board.md §3・§5）。 | readRaceParam, myPartsCount, MY_RACE_SCENE, MY_RACE_CARDS, MY_RACE_DEFAULT_ITEMS ほか1件 |
| `src/pure/myRaceRecent10.js` | /my のレースボード「直近10走」部品（docs/design/my-dashboard/race-board.md §3 `myRace.recent10`… | recentRunsBefore |
| `src/pure/myVenueMeetView.js` | /my の会場の部品「今節の得点率と勝負駆け」（B5）の見せ方を決める。会場→今日の節は getSeriesOfDate（start_date が今日を含む節だ… | venueMeetView, foldHeightPx, NOT_OPEN_STATES, AFTER_PRELIM_STATES, FOLD_BASE_PX ほか3件 |
| `src/pure/nigashiStats.js` | 逃し率（オーナー 2026-11-25）: 2〜6コースに入った走のうち、1コースの艇に逃げで1着を取られた走の割合。 | buildNigashiBreakdown, buildCourseWinRate, nationalNigashiBaseline, nigashiByCourse |
| `src/pure/oddsMath.js` | オッズの計算（BOA-430 で RaceOddsListTab.jsx から移した。計算は変えていない）。 | formatOdds, compositeOdds, latestSnapshotWith, popularityRanks, expandTickets ほか2件 |
| `src/pure/outcomePreview.js` | AI予想タブの出目分布の参考表（「{n}号艇が1着の場合の出現パターン」）の分母。 | boatWinsOf, patternRate |
| `src/pure/outerAlert.js` | 5号艇・6号艇アラート（外枠が絡みやすいレース）の画面の組み立て。spec FR-1、plan §5。 | droppedAlerts, cancelledAlertCount, listAlerts, splitByDeadline, judgeAlerts ほか5件 |
| `src/pure/outerAlertBands.js` | 5号艇・6号艇アラートの帯の実績（研究の確認の期 2024-01-01〜2025-12-02 に、その帯で実際に3着内に入った件数。新人の艇を除く）。 | alertBoatsOf, OUTER_ALERT_MODEL_VERSION, OUTER_ALERT_BAND_PAST, OUTER_ALERT_PAST_PERIOD, OUTER_ALERT_WINDOW_DAYS ほか2件 |
| `src/pure/outerAlertLiveDay.js` | 5・6号艇アラートの一覧に足す、展示後の判定（純粋関数）。朝の判定は変えず、艇ごとの印と、展示後だけに付く艇を返す。 | liveDayOf, liveOnlyItems, alertKey |
| `src/pure/outerAlertLiveDecide.js` | 締切前の再予想（5・6号艇アラート、ADR-0117）の判定と書く行（純粋関数）。読み書きと木の評価は呼び手。 | previousRaceWeather, windowReason, liveDecision, morningMatrix, condTop ほか5件 |
| `src/pure/outerAlertLiveFeatures.js` | 5・6号艇アラート（AI予想）を展示の後・締切前に出し直すときの、木に入れる特徴量の組み立て（研究の版 (c')）。 | exhibitionColumns, previousRaceWeatherColumns, lateColumns, firstStageMatrix, MORNING_COLS ほか4件 |
| `src/pure/outerAlertLiveStages.js` | 2着の段（条件: 1着の艇）・3着の段（条件: 1着と2着の艇）の木の行を作る。研究 cond_model.py の stage_feats（use_pm=Tr… | stageColumnNames, stageRows, REL_COLS |
| `src/pure/outerAlertLiveTrifecta.js` | 締切前の再予想（5・6号艇アラート、ADR-0117）の木の評価と3連単120組の組み立て。研究 cond_model.py の | winProbabilities, conditionalProbabilities, trifectaProbabilities |
| `src/pure/outerAlertLiveView.js` | 展示の後に計算し直した AI 予想（outer_alert_live、ADR-0117「画面」）を画面に出すときの組み立て（純粋関数）。 | liveMergedRow, liveAlertOn, liveMarks, LIVE_ALERT_LINES, LIVE_ALERT_RECORD ほか4件 |
| `src/pure/outerAlertPhase.js` | トップと /today の「外枠が絡みやすいレース」「今日走る新人」が、いまの時刻と件数でどの面を出すか。 | alertPhase, rookiePhase, PREDICTION_READY_HHMM, isBeforeReady |
| `src/pure/outerAlertRookie.js` | AI予想タブの新人の行の下に出す事実の1行（spec FR-4、オーナー決定 2026-12-10「事実の1行＋注」、 | rookieFactLine |
| `src/pure/outerAlertRookieToday.js` | トップと /today の「今日走る新人」の組み立て（spec FR-2、承認モック4版の2）。材料は rookie_daily の今日の行（前日までの記録）、 | lastMonths, debutSpan, monthlySeries, listRookiesToday, countRookiesNotOpen ほか2件 |
| `src/pure/outerAlertTrifecta.js` | AI予想タブの 3連単120通りの見込み（outer_alert_predictions.p_trifecta、C1 の v2）を画面の形にする純粋関数。 | trifectaIndex, firstSecondMatrix, thirdGiven, rankedTrifecta, argmaxBoat ほか2件 |
| `src/pure/pageHead.js` | 生の HTML の head（JS の前の HTML にページごとの title・description・canonical・JSON-LD を全ての UA に… | pageHeadRoute, pageHeadListRoute, pageHeadApiRoute, getPastVenuePageMeta, isFutureRaceDate ほか19件 |
| `src/pure/perfTiming.js` | 実利用者の速さの計測（perf_start_*・perf_lcp_*）の純関数。値は ms の整数で、 | resourceCacheKind, perfEventName, lcpValue |
| `src/pure/periodLinesLayout.js` | ミニ出走表の6艇の期ごとの線（V-29・V-34、オーナー 2026-12-01 案B）の並べ方と座標の計算。描くのは | periodLinesOf, periodLineScale, periodLineSegments, periodLineEnds, gradeChangedAt ほか2件 |
| `src/pure/predictionAssistBets.js` | 思考アシスト（BOA-430）の艇の行・賭式・オッズ・更新の間隔の計算。純粋関数だけ。 | courseFilled, buildRacers, oddsByBetType, boxBets, roughState ほか12件 |
| `src/pure/predictionAssistBoardParts.js` | 思考アシスト（BOA-430）のボードの部品のうち、文言（src/data）を読まない計算。純粋関数だけ。 | firstPlaceComposite, missingFirstBoats, LENSES, stText, METRICS ほか1件 |
| `src/pure/predictionAssistDeepDive.js` | predictionAssistDeepDive - 思考アシストの深掘りの部品（今節の各走・前の5走・コースの1着・着の色と点・会場の成績の無い艇・得意の決ま… | meetRuns, priorRuns, courseWins, fmtFactPair, finishOf ほか4件 |
| `src/pure/predictionAssistGuide.js` | 思考アシスト（BOA-430）のガイドの段の組み立て。純粋関数だけ。 | guideStepsWith |
| `src/pure/predictionAssistPower.js` | predictionAssistPower - 思考アシストの機力の部品（項目ごとの一番・部品交換・チルトの違う艇・オリジナル展示の種別）。 | powerWinners, partsChangedBoats, tiltOutliers, OX_RULE |
| `src/pure/predictionAssistScope.js` | 思考アシスト（BOA-430）の画面のモデルのうち、範囲・荒れ・類似レース・級の並び・最良値・決まり手の計算。純粋関数だけ。 | b1Cell, sameClassLabel, baseVerdict, roughCard, roughWithInCaution ほか12件 |
| `src/pure/predictionAssistState.js` | 思考アシストのページの状態（useReducer の初期値と操作）と、画面の部品に依らない取り出し。 | createAssistReducer, deepRunsOf, placeAxisOf, courseByBoatOf, buildBetSummary ほか3件 |
| `src/pure/predictionModel.js` | — | makePrediction |
| `src/pure/pretestRankOf.js` | 前検の順位に「N人中」を添えるときの N を決める（M2 比べる相手と母数、取りまとめ 2026-12-10・12-11）。 | rankedCountByDate, pretestTotalOf, pretestTableTotalOf |
| `src/pure/raceBundle.js` | レース詳細の読みの束（ADR-0122）の、鍵の形と失敗の判定。画面と束の口の両方が使う。 | bundleKey, isPlainRead, classifyBundleStatus, classifyReadStatus, retryDelayMs ほか1件 |
| `src/pure/raceBundleSource.js` | 画面の側の束の受け口（ADR-0122 決定1・5）。開いたレースの束を1本取り、その区間の読みに束から答える。 | createRaceBundleSource, BUNDLE_PARTS |
| `src/pure/raceHintCells.js` | 龍神ヒント（BOA-1814）の静的な値の読み戻し。JSON は「軸の一覧＋数の並び」で詰めてある（作るのは | unpackCells, readRaceHint |
| `src/pure/raceHintInput.js` | 龍神ヒント（BOA-1814）の入力。画面が持つこのレースの値を raceHintPick.js の input の形にする。 | buildRaceHintInput |
| `src/pure/raceHintLoss.js` | 龍神ヒント（BOA-1814）の「①が負けた時」の一言。会場×①②の級の組で、①以外が勝ったレースの勝った艇と決まり手を数える。 | zWithin, lossLine, LOSS_LINES, pairBasis |
| `src/pure/raceHintNames.js` | 龍神ヒント（BOA-1814）の数字の名前と、件数の文。数字には何の割合かを添え、件数は数えた条件まで書く。 | lineName |
| `src/pure/raceHintPick.js` | 龍神ヒント（BOA-1814）の、レースに当てはまる過去の数字の候補と、出す順の選び方。 | flyingRuns, motorDiffs, raceHintCandidates, pickRaceHints, PICK_LINES ほか3件 |
| `src/pure/raceHintText.js` | 龍神ヒント（BOA-1814）の一言。候補（raceHintPick.js）を、ファンの言葉の1文と根拠の値にする。 | cellVerdict, personVerdict, raceHintLines, SAY_LINES |
| `src/pure/raceHintView.js` | 龍神ヒント（BOA-1814）の行を、欄の表示の形にする（期間の折り返し、今日の話の行、開いた下の行、負けた時の内訳） | periodParts, lossByBoat, lossAll, frontPeriod, countNotes ほか5件 |
| `src/pure/raceId.js` | selectedRace からDBの race_id（YYYY-MM-DD-VV-RR）を導出する | getRaceId, parseRaceId, raceWindowStart |
| `src/pure/raceIndicatorText.js` | レース分析指標の字の小さな部品（決まり手・部品名の訳、数値化、オリジナル展示の行の素、展示進入・想定コース1着率の字）。画面の部品 | originalExhibitionKindLabels, buildOriginalExhibitionRowBases, isExhibitionCourseOutOfRange, expectedCourseWinRateText, TECHNIQUE_KEY_BY_NAME ほか7件 |
| `src/pure/raceModel.js` | — | makeRaceEntry, makeRace |
| `src/pure/raceMotorBreakdown.js` | モータ情報タブの一覧表（getRaceMotorBreakdown の返り値）の行の組み立て。 | pastMotorRows, recalcMotorRows, commonStatsPeriodStart, settleMotorBreakdown |
| `src/pure/raceSizing.js` | — | raceSizing |
| `src/pure/raceStageConfig.js` | レースステージ（予選/準優勝戦/優勝戦等）のバッジ表示設定 | getRaceStageKey, isFinalStage, getRaceStageBadge, getRaceStageCategory, raceStageLabel |
| `src/pure/raceTabHref.js` | レース詳細へのリンク先のタブ。人のカード（RaceCard・VenueRaceBlock は RaceCardState から）とボット向け HTML のモデル… | aiTabHref, raceDetailHref |
| `src/pure/racecardRateWindow.js` | 公式の出走表の勝率・2連率・3連率の集計の窓（公式「本サイトについて」の「出走表 勝率 2連率 3連率 算出期間」）。 | racecardRateWindowOf |
| `src/pure/racerAge.js` | 選手の満年齢（選手ページの PC の見出し、pc-zero 4/5）。生年月日と今日（どちらも "YYYY-MM-DD"、今日は JST）から数える。 | racerAgeOn |
| `src/pure/racerBoatReturns.js` | 選手ページの枠番別回収率（表と、枠番ごとの通算の推移）を、絞り込みが効く走ごとの履歴から数える | matchesFilter, boatReturnRows, boatReturnSeries, boatTopWinShares, BIG_WIN_PAYOUT |
| `src/pure/racerBodyInject.js` | 選手ページの HTML に、本文と画面の初期値の材料（種）を差し込む（middleware の枝）。純関数。 | racerBodySwitch, injectRacerBody |
| `src/pure/racerCareerStats.js` | — | isCareerFinalStage, isCareerStart, careerFinishPoints, careerWinRate, isCareerFinalAppearance ほか2件 |
| `src/pure/racerConditionDiff.js` | — | twoGroupZ, isConditionDiffSignificant, COND_RATE_MIN_RUNS, COND_Z_CRITICAL |
| `src/pure/racerEntryCourseFilter.js` | 選手ページの成績の絞り込み「進入コース」（オーナー 2026-11-25）。 | filterByEntryCourse, entryCourseCounts, firstEntryCourseDate, ENTRY_COURSES |
| `src/pure/racerHistoryWindow.js` | 選手ページの走ごとの履歴の窓（getRacerRaceHistory の期間）と、その窓を月ごとに分ける計算。 | racerHistoryWindowStart, addDaysIso, monthRanges, racerAllPeriodLabel, RACER_HISTORY_DAYS |
| `src/pure/racerLabels.js` | 選手の札の束（名前の右に並べる札）の並びを決める純関数（オーナー 2026-12-19「イン屋を先に」）。 | racerLabelList, LABEL_ORDER, VENUE_BRANCH, isLocalRacer |
| `src/pure/racerLatestEntry.js` | 選手ページの冒頭の1行目「MM/DD の出走表」（#3258 の #2）。 | officialPeriodKey, officialPeriodStart, latestEntryLine, latestFlyingLate, F_COUNT_RELIABLE_FROM |
| `src/pure/racerMeetMotors.js` | 選手の推移の線の下の段（レーン B の after B、オーナー 2026-11-25 承認のモック mock-motor-trend/mock.html の … | racerMeetsOf, motorRankPct, motorRankTier, meetMotorBand, MEET_GAP_DAYS |
| `src/pure/racerMeetStanding.js` | — | racerMeetStandingOf, excludedReasonOf, barIndexAt, baseRaceIdOf, excludedReasonKey |
| `src/pure/racerModel.js` | — | makeRacer, makeRacerSeriesPoint |
| `src/pure/racerName.js` | 出走表の選手名（「丹下」「将」の間を全角スペース3つで詰めた表記）を姓と名に分ける。 | splitRacerName, formatRacerKana |
| `src/pure/racerNewsDate.js` | 選手ニュースの記事の日付（出典の記事が出た日 published_at）の「YYYY-MM-DD」。読めなければ null。 | newsDateKey, formatNewsDate, newsAgeDays, filterFreshNews, hasFreshNews ほか2件 |
| `src/pure/racerOfficialPeriodStats.js` | — | periodLabel, periodAppliedLabel, periodRangeLabel, buildPeriodRows, buildCourseRows ほか8件 |
| `src/pure/racerPageHead.js` | 選手ページ（/racer/:id）の head の値（title・description・canonical）。人の画面（src/pages/RacerProf… | periodSentence, racerPageMeta |
| `src/pure/racerPopularityPeriod.js` | 「人気と実際の勝ち数」の期間の始まり。書き手（scripts/lib/racerPopularityRecordJob.js）と画面が同じ値を読む | POPULARITY_FIRST_DATE, hasPopularityPeriod |
| `src/pure/racerPopularityRecord.js` | 「人気と実際の勝ち数」の計算（純関数）。締切時の3連単オッズから艇ごとの1着・3着内の確率を出し、 | racePopularityRecord, sumByRacer, POPULARITY_GAMMA, POPULARITY_RULE_VERSION |
| `src/pure/racerPopularityView.js` | 「人気と実際の勝ち数」の画面の形。RPC get_racer_popularity_record の応答（列の名前）を知るのはここだけ。 | toPopularityView, POPULARITY_ROW_HINTS, POPULARITY_CARD_HINT, shortPeriod, longPeriod |
| `src/pure/racerRank.js` | 選手ページの「全選手の中の順位」の計算（純関数。オーナー承認 2026-12-16、案A。docs/design/racer-rank-view/）。 | entryFromPeriodRow, listedEntries, rankOf, rankInterval, WIN_SD_PER_RUN ほか2件 |
| `src/pure/racerRankView.js` | 選手ページの「全選手の中の順位」の画面用の組み立て（純関数。承認 2026-12-16 の案A）。 | axisPos, buildRankView, DIST_BINS |
| `src/pure/racerRawBody.js` | 選手ページの生の HTML の本文。取得の間に合わない読み手に、名前・級・公式成績を残すための短い形で、 | racerRawBodyHtml |
| `src/pure/racerRecentForm.js` | 「直近30走の2連対率」の順位表の計算（純関数）。元の行は表 racer_recent_form（1選手1行、件数だけ。docs/design/racer-re… | isListedRecentRow, buildRecentFormRanking, RECENT_WINDOW, PREV_DAYS, RECENT_MAX_DAYS ほか3件 |
| `src/pure/racerRunRows.js` | 1選手の走ごとの行（推移の図の1走1点と、押したときの枠の中身）を、出走の行・結果・本番ST の行から作る。 | finishRankOf, runRowsOf |
| `src/pure/racerRunsTables.js` | RPC get_racer_runs（マイグレーション 212・213、ADR-0113）の行を、6表の行の形へ戻す（純関数）。 | tablesFromRacerRuns, officialGradeOf |
| `src/pure/racerScopedRunTables.js` | RPC get_racer_scoped_race_rows（マイグレーション 203）の行を、6表の行の形へ戻す（純関数）。 | tablesFromRacerScopedRuns |
| `src/pure/racerSeed.js` | 選手ページの「種」: サーバーが生の HTML に埋め、React が最初の描画の初期値にする材料（ADR-0114 の 2026-12-29 追記）。 | buildRacerSeed, parseRacerSeed, RACER_SEED_VERSION, RACER_SEED_ELEMENT_ID, RACER_SEED_PERIOD_COLUMNS ほか1件 |
| `src/pure/racerStBaseline.js` | 選手ページの ST の推移に引く「今の級×同じ進入コースの全国平均」（オーナー 2026-11-27、ファン4人の議論の推奨）。 | stCourseGradeAvg |
| `src/pure/racerStRanking.js` | 選手どうしの ST の順位表「スタートの速さランキング」の計算（純関数。オーナー承認 2026-12-11 のモック v2）。 | isListedRow, rankingMetricsOf, buildStRanking, RANKING_WINDOW, RANKING_MAX_DAYS ほか2件 |
| `src/pure/racerStRankingView.js` | — | axisPercent, bandSpan, fieldAverage, formatMetric, formatTick ほか3件 |
| `src/pure/racerStartMetrics.js` | 選手ページ「スタートの速さ」の札と、STの推移のトップSTの印の計算（純関数。オーナー承認 2026-12-10 のモック v5）。 | raceStStanding, summarizeStartMetrics, COURSE_BASELINE, COURSE_BASELINE_PERIOD, START_METRICS_WINDOW |
| `src/pure/racerStructuredData.js` | 選手ページ（/racer/:id）の構造化データ（ProfilePage＋Person・BreadcrumbList の JSON-LD）。人の画面（Racer… | racerStructuredData |
| `src/pure/racerTechniqueRanking.js` | 決まり手別の1着率ランキング（まくり・まくり差し・差し）の計算（純関数）。元の行は表 racer_course_technique_stats の | nationalTechniqueRate, buildTechniqueRanking, TECHNIQUE_MIN_RUNS, TECHNIQUES |
| `src/pure/racerTermProgress.js` | — | termStartOf, termsAfterOfficial, termProgress, termChartValues |
| `src/pure/racerTermRank.js` | — | termAccidentRate, termRankRows, a1WinRateLine, termEndOf, A1_RULE |
| `src/pure/racerTodayContext.js` | 選手ページの「今日の出走」の直下の1段（#3258 の #3）: 今日の枠のコース成績（公式3期）・その場の当地成績・今節の着順。 | pickContextRun, courseCell, venueCell, meetFinishRuns, meetFinishes ほか1件 |
| `src/pure/racerTodayRuns.js` | — | splitTodayRaceId, finishLabelOf, buildRacerTodayRuns, todayRunsMeetLabel |
| `src/pure/racerTrendSeries.js` | 選手の成績の「推移の線」（直近 N 走ごとの移動）を作る（2026-11-24 オーナー決定、モック改訂3）。 | trendSeries, trendGapIndexes, TREND_WINDOW, TREND_MAX_POINTS, TREND_GAP_DAYS ほか1件 |
| `src/pure/racerTrifectaInvolvement.js` | 選手ページの「3着以内のレースの3連単配当」（表と通算の推移）を、絞り込みが効く走ごとの履歴から数える | trifectaInvolvementRows, trifectaInvolvementSeries, MANSHU_PAYOUT, TRIFECTA_TREND_START |
| `src/pure/racerWinRateSteps.js` | 選手の勝率の推移を公式の期ごとの段で出すための形（2026-11-24 オーナー決定「勝率は期ごとの段」）。 | winRateSteps, stepLabelParts, periodColumns, PERIOD_STATS_COLUMNS |
| `src/pure/rawBody.js` | 生の HTML の本文（トップ・/today・会場ページ）のモデルを組む純関数（docs/design/raw-html-body/design.md §12.… | buildRawBodyModel, RAW_BODY_KINDS |
| `src/pure/rawBodyRaces.js` | 朝の AI予想が出る前の生の HTML の本文（/today・/venue/N）に、人の画面がその時間に出している物を足す。IO・時計なし。 | withDayRaces |
| `src/pure/rawBodyTop.js` | トップの生の HTML の本文に、人の画面が時刻に依らず出している物を足す（docs/design/raw-html-body/design.md §12.1）… | withTopScreen |
| `src/pure/rawBodyVenue.js` | 開催の無い日の会場ページ（/venue/N）の生の本文に足す部分（docs/design/raw-html-body/design.md §3・§4.4）。IO… | withClosedVenue |
| `src/pure/relayFetch.js` | 画面の読み取りを中継（/api/sb、ADR-0116）へ振り分ける fetch（段2、設計 docs/design/data-cdn-cache/design… | toRelayRequest, isUpstreamFailure, needsDirectRetry, createRelayFetch, RELAY_TABLES ほか1件 |
| `src/pure/retryOnStatementTimeout.js` | — | isStatementTimeout, retryOnStatementTimeout, STATEMENT_TIMEOUT_CODE |
| `src/pure/returnReason.js` | 初回の訪問者に次に来る理由を渡す案内「今節の続き」の純関数（docs/design/return-reason/spec.md）。 | firstDayToWrite, parseReturnCard, newReturnCard, returnCardBlocker, finalDayInfo ほか10件 |
| `src/pure/rookieYear.js` | 選手ページの新人の札: 公式の登録期から「1年目・2年目」を決める（オーナー 2026-12-17「登録期で判定して『1年目・2年目』と出す」）。 | parseRegistrationPeriod, latestRegistrationPeriod, rookieYearOf |
| `src/pure/runMeetSummary.js` | 選手ページのレース一覧の、節ごとの要約の数え方（純関数、オーナー 2026-12-16「レース一覧は B で進める」）。 | runStats, finishSequence, summarizeMeets |
| `src/pure/sameMeetWindow.js` | 部品交換の前後の展示タイムの窓（モーターの日ごとの系列から、交換の日の前・後の日を最大 n 日）。 | sameMeetWindow |
| `src/pure/scheduleModel.js` | — | makeDigestDay, makeDigestRow |
| `src/pure/semifinalCount.js` | — | countSemifinalsByRacer |
| `src/pure/seriesDailyRanks.js` | 今節の順位（当サイトの計算）を、選手ごとに「その日の終わりの時点」で日ごとに並べる（純関数、/my のレースボードの R3a）。 | seriesDailyRanks |
| `src/pure/seriesDailyRates.js` | 今節の平均着順点（得点率）を、選手ごとに「その日の終わりの時点」で日ごとに並べる（純関数、R-205）。 | seriesDailyRates |
| `src/pure/seriesPoints.js` | seriesPoints - 今節の得点率（phase a FR-3 Phase B） | normalizeStage, classifyStage, isExcludedStage, scoreTableFor, prelimEndRaceIdOf ほか21件 |
| `src/pure/seriesPointsParts.js` | — | prelimEndDayOf, noRaceDaysOf, semifinalRaceIdsOf, semifinalSlotsOf, isAbsentStartRow ほか10件 |
| `src/pure/shareVariants.js` | 共有ボタンの投稿文（AI予想・展開予測的中の結びの2種）の文面の選び方。 | SHARE_PREDICTION_VARIANTS, SHARE_TURN_HIT_VARIANTS, sharePredictionKey, shareClosingKey, pickVariant ほか1件 |
| `src/pure/shellVersion.js` | 外枠（/index.html）と、それを HTTP で取るコード（api/_lib の page-html の関数・head の差し込みの middleware… | shellVersionTags, isOwnShell, STATIC_SHELL_PARAM |
| `src/pure/siteFeedback.js` | サイト全体のご意見ボックス（site_feedback）の決まり。画面（src/components/siteFeedback/）と | feedbackPageType, isFeedbackHiddenPath, canSendFeedback, buildSiteFeedbackRow, FEEDBACK_KINDS ほか4件 |
| `src/pure/siteUpdates.js` | — | BANNER_DAYS, NEW_DAYS, MAKING_MAX, isWithinJstDays, visibleUpdates ほか3件 |
| `src/pure/sixBoatCourseStats.js` | 6艇の想定コース別成績（公式の直近3期、BOA-1291）。取得・表示は呼び出し側で行う。 | courseRowDir, oftenCourses, periodsBefore, buildSixBoatCourseRows, buildSixBoatLocalRows ほか1件 |
| `src/pure/slitCourseBoard.js` | 全国・全場の表の「スリット隊形×コース」（候補④ 段3）の表の形。RPC get_slit_course_board（マイグレーション 226）の jsonb … | buildSlitCourseBoard, SLIT_BOARD_CLASSES, SLIT_BOARD_DAYS, SLIT_BOARD_METRICS, SLIT_BOARD_ROWS ほか3件 |
| `src/pure/slitCourseTally.js` | スリット隊形×コースの1着・2着以内・3着以内を1日分数える（純粋関数）。書き手は slit_course_daily・slit_course_days | boat1ClassOf, judgeRace, tallySlitCourseDay, SLIT_COURSE_RULE_VERSION, SLIT_COURSE_CLASSES ほか2件 |
| `src/pure/slitForms.js` | スリットの形の判定（純粋関数）。src/utils/analogyScenario.js（凍結）から移した。動きは変えない。 | slitForms, SLIT_FORMS, roundHalfUp, stCent, SLIT_LEVELS |
| `src/pure/snsObservationChecks.js` | SNS観測の入力の検査（src/utils/snsObservations.js の validateObservationInput の中の検査を、順を変えず… | assertObservationEnvelope, assertMetricAndSource, assertObservedAt, assertPeriodBounds, assertDataThrough ほか7件 |
| `src/pure/snsObservationWindows.js` | SNS観測の共通契約。ネットワーク・認証・環境変数に依存しない。窓・取得元・指標・時刻の判定（src/utils/snsObservations.js から移し… | windowsFor, displayWindowFor, observationPeriod, OBSERVATION_WINDOWS, FULL_PICTURE_FORMAT ほか10件 |
| `src/pure/snsPostText.js` | — | buildPostText |
| `src/pure/stFormat.js` | ST の公式の書き方（0.15 → 「.15」。小数2桁で先頭の 0 を落とす）。フライングの「F.01」の数字の側にも使う | formatStShort |
| `src/pure/suijinsai.js` | /my の「この1週間に水神祭を迎えた新人」の材料の組み立て（純関数。読み書きはしない）。 | suijinsaiAsOf, suijinsaiWindow, suijinsaiRow, buildSuijinsaiRows, SUIJINSAI_DAYS |
| `src/pure/techniqueNames.js` | 決まり手の英語キー → 日本語の名前。展開予測（src/utils/turnPrediction.js）をやめた後も、データ出走表などの | TECHNIQUE_NAMES |
| `src/pure/tenkaiMaterials.js` | 展開の材料カード（案A）の行の組み立て（純関数）。設計: docs/design/race-tenkai-materials/spec.md | buildTenkaiRows, MIN_RELIABLE_RUNS, OUTSIDE_MAKURI_REFERENCE |
| `src/pure/tenkaiRaceRow.js` | 展開の材料カードのレース単位の1段「外からのまくり系の1着」（純関数）。設計: docs/design/race-tenkai-materials/race-r… | raceRowKey, buildRaceRow |
| `src/pure/tide.js` | 気象庁の潮位表（推算）の読みと、締切の時刻の潮位・位相（docs/design/data-gaps/db-draft.md §2）。 | parseTideLine, tideAtMinute, toStationDailyRow, fromStationDailyRow, TIDE_PHASES ほか1件 |
| `src/pure/tideVenueView.js` | 会場ページ「潮と成績」の見せる値（docs/design/data-gaps/analysis/tide-display.md）。 | tideVenueView, barScaleMax, minuteOfClock, todayTide, TIDE_METRICS ほか1件 |
| `src/pure/todayAiPicks.js` | トップと /today の「今日の AI予想」（承認モック版14、docs/design/outer-boats-alert/mock/approved.md … | allPicksRemoved, emptyPicksText, listPicks, filterPicks, venuePicksOf ほか13件 |
| `src/pure/todayInCautionNotes.js` | 朝の一覧の morning_digest_days.notes.inCaution（当日の全レースのイン崩れ注意度）の組み立てと検査。 | buildInCautionNotes, readInCautionNotes, withLiveRaces, summarizeInCautionNotes, IN_CAUTION_NOTES_VERSION |
| `src/pure/todayLiveRaces.js` | 当日の races の今の締切と中止を、朝の一覧（morning_digest_*）に当てる形（withLiveRaces の live）にそろえる。 | liveRacesOf, liveRacesOfVenues, liveDayCounts, withLiveStartTime |
| `src/pure/todaySizing.js` | /my 今日のボードの部品ごとの最小・既定・最大（列・段、PC の格子）。MyDashboard.jsx から分けた（既定の段を verify-today-si… | todaySizing |
| `src/pure/trendChartHeight.js` | /my の部品の推移の図（fit）の高さ。幅 650px までは幅の0.4倍（170〜260）、それより広いと幅 1px につき 0.15px ずつ伸ばし、36… | trendChartHeight, wideChartHeight, TREND_H_KNEE, TREND_H_MAX |
| `src/pure/trendMetricScale.js` | 推移の図（TrendChart・TrendTooltip）の指標ごとの尺度（オーナー 2026-11-26、時系列の残り44件の前提 PR-0）。 | trendScaleOf, formatTrendValue, TREND_SCALES |
| `src/pure/upcomingDeadlineRaces.js` | トップの「まもなく締切のレース」の節（PV09 T1・案 B、BOA-1690）の行を選ぶ純関数。 | selectUpcomingDeadlineRaces, findNextRaceBy, moreButtonVenues, UPCOMING_MAX_ROWS, UPCOMING_MOBILE_VISIBLE ほか1件 |
| `src/pure/venueCourseFeature.js` | 会場ページのコース別の節の「24場中の順位・同じ水面で近い会場・記事」を組む | venueCourse1Rank, nearVenuesByWater, venueFeatureArticle, NEAR_PT, MAX_NEAR |
| `src/pure/venueCourseTableRows.js` | 会場ページの「コース別成績と特徴（直近1年）」の表の行を組む（BOA-1687 GS02 V1）。 | venueCourseTableRows, VENUE_COURSE_SECTION_ID |
| `src/pure/venueDayStrip.js` | 会場ページの「この日の水面傾向」の 1R〜12R の帯（会場の特徴のレーン、オーナー承認 2026-12-05）。行は「風」「波」「1着」の3つ。 | windKindOf, venueDayStrip, boat1WinsOf, winnersOf, WAVE_BAR_CAP_CM |
| `src/pure/venueGuideArticles.js` | 会場ページの「<会場>の攻略記事」に出す記事を選ぶ（BOA-1692 GS02 V2）。 | venueGuideTitle, selectVenueGuideArticles, VENUE_GUIDE_CATEGORY, MAX_VENUE_GUIDE_ARTICLES |
| `src/pure/venueLead.js` | — | venueLeadOf |
| `src/pure/venueMeetMotors.js` | 会場ページの「今節のモーター」の計算（BOA-1744。設計は docs/design/venue-meet-motors/plan.md、 | motorRates, monthsBetween, monthlyCumulative, meetCumulative, firstPointIndex ほか9件 |
| `src/pure/venueModel.js` | — | makeVenue |
| `src/pure/venueTodayCards.js` | /my「お気に入り会場の今日」の会場カード（案A、オーナー 2026-12-23）。 | minutesUntil, inWinsOf, buildVenueTodayCards |
| `src/pure/venueTrendToday.js` | /my の「今日の会場の傾向」（my.venueTrendToday）の行を組む純関数（design.md §8 の9）。 | buildVenueTrendRows |
| `src/pure/venueUsualRates.js` | — | venueUsualRates |
| `src/pure/venueWindRows.js` | 会場ページの特徴の節「風の向きと強さで、1コースの1着率は変わる？」の行を組む（会場の特徴のレーン、オーナー承認 2026-12-05）。 | venueWindRows, venueWaveRows, venueWindCompass, VENUE_WIND_SECTION_ID, VENUE_WIND_BIN_KEYS ほか4件 |
| `src/pure/venueWindToday.js` | 会場ページの風の表（#wind）に、今日の風を上乗せする値を組む（会場の特徴のレーン。形は見本 v3、オーナー 2026-12-06「方位つきで作って」→「1行… | compassKeyOf, venueWindToday |
| `src/pure/visitDays.js` | — | VISIT_DAYS_KEY, VISIT_WINDOW_DAYS, nextVisitDays, favHolder |
| `src/pure/wakuNariBaseline.js` | 選手の枠なり進入率を、全選手の枠ごとの枠なり率と比べる（純関数）。 | compareWakuNari, WAKU_NARI_MIN_RUNS |
| `src/pure/wilson.js` | wilson - 二項比率のWilson信頼区間（純関数） | wilsonLowerBound, wilsonInterval, wilsonLowerBoundFromRate, isSmallSample |
| `src/pure/winRateMidTerm.js` | 出走表の基本情報の「勝率の推移」に、今期の途中（当サイトの集計、racer_term_stats）を点線で足してよいレースか（案B）。 | dayBefore, lastAggregatedDay, midTermStartForRace, midTermsForRace, midSteps |
| `src/pure/windSector.js` | 風の扇形×風速の5区分（weather-in-escape の事前登録 3.1、docs/design/data-gaps/plan.md §3.1）。 | windSectorOf, WIND_SECTORS, VENUE_ARROW_OFFSET |
| `src/pure/winningTechniqueSummary.js` | 決まり手タブの結論の一言と枠ごとの1着率（#3258 の #5）。 | winningTechniqueSummary, SMALL_WIN_COUNT |
| `src/pure/winningTechniques.js` | — | COURSE_DEFAULT_DISTRIBUTION, COURSE_DEFAULT_DEFENSE |

## scripts/lib/pure — スクリプトだけが使う純関数

自分の中と src/pure だけを読める（片方向）。条件は src/pure と同じ（verify-pure-imports.js）。

| ファイル | 役割 | 主なexport |
| --- | --- | --- |
| `scripts/lib/pure/courseTechniqueNational.js` | コース別の決まり手の表の色の物差し（全国の同じコースの値）を数える。純関数。 | countCourseTechniques, renderCourseTechniqueNational, COURSE_TECHNIQUE_NATIONAL |
| `scripts/lib/pure/morningImageA.js` | — | sheetHtml, answerHtml |
| `scripts/lib/pure/morningImageB.js` | — | rookiesHtml, finalHtml, clipTitle |
| `scripts/lib/pure/morningMaterial.js` | 毎朝の /today の X 投稿（docs/design/morning-post-rebuild）の材料の形と、材料から選ぶ部品（純関数）。 | topCaution, topTies, alertsShown, monthsSince, rookiesShown ほか2件 |
| `scripts/lib/pure/morningPost.js` | 毎朝の /today の X 投稿の本文（docs/design/morning-post-rebuild/spec.md「本文」、純関数）。 | cheerOf, buildMorningPost, CHEERS, CHEER_EPOCH, MORNING_DISCLAIMER ほか4件 |
| `scripts/lib/pure/morningPostType.js` | 毎朝の /today の X 投稿の型の選び方（docs/design/morning-post-rebuild/spec.md「型の選び方」、純関数）。 | daysBefore, bigFinal, chooseMorningType, MORNING_FINAL_KINDS, MORNING_HISTORY_DAYS ほか1件 |
| `scripts/lib/pure/morningViews.js` | 毎朝の X 投稿の画像の view（morningImageA.js・morningImageB.js の *Html が受ける形）を、材料（morningMa… | alertBoatOf, sheetViewOf, answerViewOf, rookiesViewOf, finalViewOf |

## scripts/lib — バッチ・取得・集計の共通ロジック

日次バッチ・スクレイピング・Vercel Cron から使う。DBに触れるものと純粋な計算が混在する。

| ファイル | 役割 | 主なexport |
| --- | --- | --- |
| `scripts/lib/accuracyCacheStats.js` | — | summarizeHits, computeStats, jstDateStr, addMonths, volatilityByLevel ほか4件 |
| `scripts/lib/alertKit.js` | 見張りの CLI（cost-alerts・cron-watch・actions-fresh・competitor-watch・費用の取得）が写して重ねていた部品… | readKeychain, postSlack, writeStateAtomic, SLACK_WEBHOOK_KEYCHAIN, freshAlerts |
| `scripts/lib/analogyDispatch.js` | BOA-271 アナロジー・ファインダー: GitHub Actions の workflow_dispatch を Vercel Cron から起動する（学習… | morningInputs, morningRetryNeeded, morningShouldDispatch, dispatchWorkflow, createAnalogyDispatchRun ほか3件 |
| `scripts/lib/analogyV16Exhibition.js` | アナロジー・ファインダー v16 の展示後の段（BOA-271 tasks T4-2・T4-3。plan「展示後の段」）。 | selectExhibitionTargets, exhibitionNeighbors, displayRow, runAnalogyV16Exhibition, MAX_RACES |
| `scripts/lib/analogyV16ExhibitionToday.js` | アナロジー・ファインダー v16 の展示後の段の「今日の展示の値」（today-exhibition。BOA-271 T4-2）。 | todayExhibition, BOATS |
| `scripts/lib/analogyV16Store.js` | アナロジー・ファインダー v16 の読み書きの共通部品（BOA-271 tasks T5-1・T4-3。plan「API」「展示後の段」）。 | rest, objectPath, isPastPath, readObject, clearObjectMemory ほか7件 |
| `scripts/lib/archiveDownloadSteps.js` | 取得ループ（archiveDownloader.js の runArchiveDownload）から分けた部品（リファクタ。振る舞いは変えない）。 | resolveRunDeps, planRun, createRunContext, fetchItem, classifyFetched ほか4件 |
| `scripts/lib/archiveDownloader.js` | 公式サイトの静的ファイル・ページを、生のまま保管する取得ループ（fan・月間スケジュールのCLI共通） | fetchOnce, planItems, runArchiveDownload, HARD_MIN_INTERVAL_MS, FETCH_TIMEOUT_MS ほか1件 |
| `scripts/lib/archiveFiles.js` | 取得ループ（archiveDownloader.js）の、マニフェスト（JSONL）と内容ハッシュの小さな部品。 | readJsonl, sha256, appendJsonl |
| `scripts/lib/beforeInfoParser.js` | 公式の直前情報ページ（boatrace.jp beforeinfo）の全項目パーサー（純関数。DB・取得先に接続しない） | parseStartExhibitionCell, parseBeforeInfoDocument, parseBeforeInfoPage, BEFOREINFO_PARSER_VERSION |
| `scripts/lib/beforeinfoBackfill/io.js` | 直前情報の過去分（段3）の DB の読み書き（job.js が使う）。設計: docs/design/past-data-backfill/beforeinfo… | countTriedSince, listRetries, listKbRaces, listTargets, hasBeforeinfoColumns ほか3件 |
| `scripts/lib/beforeinfoBackfill/job.js` | 直前情報（beforeinfo）の過去分の取り込み（段3）のジョブ。api/cron/beforeinfo-backfill.js が共通ラッパの run で呼… | runBeforeinfoBackfill, BEFOREINFO_BACKFILL_JOB, initialCursor |
| `scripts/lib/beforeinfoBackfill/plan.js` | 直前情報（beforeinfo）の過去分の取り込み（段3）の判断を決める純関数（DB・取得先に接続しない）。 | isProfileMorning, windowPolicyFor, beforeinfoUrl, classifyResponse, nextProgressRow ほか15件 |
| `scripts/lib/beforeinfoWeather.js` | 公式ページの「水面気象情報」の解析（BOA-358） | convertWindDirection, scrapeObservedPoint, scrapeConditions, hasAnyWeather, resolveObservedAt ほか5件 |
| `scripts/lib/blogChartPng.js` | ブログの図の PNG をビルドで書き出す（ADR 0099、docs/design/blog-charts/contract.md 8節）。 | planBlogChartPngs, enterExportMode, exportBlogChartPngs |
| `scripts/lib/blogImageDimensions.js` | ブログ画像（public/images/blog/）の実寸を、画像のヘッダーから読む（BOA-908）。 | readJpegSize, buildImageDimensions |
| `scripts/lib/boatcast/boatcastClient.js` | BOATCAST（race.boatcast.jp）への取得の共通部品: URL・間隔の制御・カナリア・403の解釈。 | buildOritenUrl, buildMotorStartUrl, createPacer, fetchBoatcast, checkCanary ほか6件 |
| `scripts/lib/boatcast/motorStartJob.js` | BOATCASTのモーター使用開始日（bc_mst。N26）の日次取得ジョブ（docs/design/boatcast-original-exhibition/… | fetchMotorStartDates, nextHistory, createMotorStartRun, MOTOR_START_JOB, ABORT_AFTER_CONSECUTIVE_FAILURES ほか1件 |
| `scripts/lib/boatcast/oritenBackfillIo.js` | オリジナル展示の過去分（段1）の DB の読み書き（oritenBackfillJob.js が使う）。設計: docs/design/past-data-ba… | countTriedSince, listRetries, listTargets, hasMetaColumns, upsertProgress ほか4件 |
| `scripts/lib/boatcast/oritenBackfillJob.js` | オリジナル展示（bc_oriten）の過去分の取り込み（段1）のジョブ。api/cron/boatcast-oriten-backfill.js が共通ラッパの… | initialCursor, runOritenBackfill, ORITEN_BACKFILL_JOB |
| `scripts/lib/boatcast/oritenBackfillPlan.js` | オリジナル展示（bc_oriten）の過去分の取り込み（段1）の判断を決める純関数（DB・取得先に接続しない）。 | venuePublishedOn, rewrittenAfterRaceDay, isFillOnly, nightWindow, nightStartOf ほか12件 |
| `scripts/lib/boatcast/oritenBackfillV0.js` | オリジナル展示の過去分（段1）の V0（shadow の mode）。設計: docs/design/past-data-backfill/oriten-bac… | pickSpread, kbSampleDates, compareToStored, v0Verdict, initialV0 ほか2件 |
| `scripts/lib/boatcast/oritenJob.js` | BOATCASTのオリジナル展示（bc_oriten。N25）の取得ジョブ（docs/design/boatcast-original-exhibition/）… | processOritenRace, evaluateVenueNoData, createOritenSlotHandler, createOritenStore, ORITEN_JOB ほか2件 |
| `scripts/lib/boatcast/oritenJobParts.js` | BOATCASTのオリジナル展示ジョブ（oritenJob.js）から分けた部品（リファクタ。振る舞いは変えない）。 | buildOritenWarnings, deleteStaleValues, tickOf, takeTick, clearTicks ほか4件 |
| `scripts/lib/boatcast/oritenParser.js` | BOATCASTのオリジナル展示（bc_oriten）ファイルの解析（純関数。DB・取得先に接続しない）。 | normalizeLabel, parseOritenText, parseMotorStartDate, ORITEN_PARSER_VERSION, ORITEN_STATUSES ほか1件 |
| `scripts/lib/boatcast/oritenRows.js` | オリジナル展示の解析結果（oritenParser.js）から、DBへ書く行・未公開（403）時の再試行の判断・ | computeOritenHash, parseLastModified, buildOritenRows, compareLabelsToMap, decideNotPublished ほか1件 |
| `scripts/lib/boatcast/oritenSchema.js` | オリジナル展示・モーター使用開始日の保存先（マイグレーション091）が、接続先のDBに適用済みかの判定。 | detectBoatcastSchema, clearBoatcastSchemaCache, ORITEN_TABLES, MOTOR_START_TABLES, BOATCAST_SCHEMA_CACHE_TTL_MS |
| `scripts/lib/boatcast/probe.js` | BOATCASTへ、Vercel（実際の本番のリージョン）から到達できるかの確認（probe）。 | createBoatcastProbeHandler |
| `scripts/lib/boatcast/publicMap.js` | BOATCASTのオリジナル展示（bc_oriten）の「公開マップ」（会場 × 項目）。事前に凍結した静的な設定。 | venueEntry, publicVenueCodes, isPublicVenue, venueOfRaceId, expectedValueRows ほか4件 |
| `scripts/lib/botHtmlParity.js` | ボット向け HTML（ADR 0089）と人の画面の照合に使う純粋な関数。 | extractBotItems, canonicalJson, normalizeHref, findMissing, classifyHtml ほか5件 |
| `scripts/lib/botHtmlParityResponse.js` | 日中の照合（scripts/maintenance/verify-bot-html-parity.js）の、応答1つ分の判定（純粋な関数）。 | pageHtmlKindOf, humanResponseProblem, generatedAtMs, isDirectRun, HOME_DISCLAIMER |
| `scripts/lib/cancellationStatus.js` | レース中止・順延検出の状態遷移ロジック（BOA-254） | isCancellationConfirmed, computeCancellationTransition, CONFIRM_STREAK_THRESHOLD, CANCELLATION_CONFIRMED, CANCELLATION_TENTATIVE |
| `scripts/lib/commentRankInput.js` | コメント順位（AI）の入力の組み立て・記号の振り方・出力の検め（評価の台本と毎日の実行で同じ推定量にするための共通） | shuffled, buildRaceInput, orderSchemaOf, validOrder, boatRanksOf ほか2件 |
| `scripts/lib/commentRankRaw.js` | コメント順位（AI）の原文の表（comment_rank_raw_comments）へ書く行を、場の出走表のページの解析結果から作る純関数と、 | buildRawRows, planRawWrites, COMMENT_RANK_VENUES, MAX_COMMENT_CHARS, sha256Hex |
| `scripts/lib/commentRankRawJob.js` | コメント順位（AI）の原文の取得（comment_rank_raw）の共通ラッパ向けハンドラー。api/cron/comment-rank-raw.js が呼ぶ… | planSites, findCommentRankDriftAlerts, runCommentRankRawJob, COMMENT_RANK_SITES |
| `scripts/lib/commentRankRawWriter.js` | コメント順位（AI）の原文の表（comment_rank_raw_comments）への書き込み（DB を読む・書く殻。決め方は commentRankRaw.… | writeRawRows, COMMENT_RANK_RAW_TABLE |
| `scripts/lib/compareWithAllowlist.js` | 違反（{ file, code, ... }）と許可リスト（{ file, code, reason }）を突き合わせる（純関数）。 | compareWithAllowlist |
| `scripts/lib/contentAutoMerge.js` | 記事の PR を人の手なしでマージしてよいかの判定（純関数。オーナー 2026-11-23「記事の PR を、審査が通り CI が緑なら | judge, REQUIRED_CHECKS |
| `scripts/lib/contentChannels/captureScreenshot.js` | ブログ/note/YouTubeサムネイル用のスクリーンショット取得。 | captureScreenshot |
| `scripts/lib/contentChannels/coverImageStrategy.js` | ブログ/note/YouTubeサムネイルのカバー画像調達方法を、ネタ種別ごとに決める。 | getCoverImageStrategy |
| `scripts/lib/contentChannels/renderCoverCard.js` | DataQuoteCard（sns-video-studio/remotion/src/DataQuoteCard.jsx）を | renderCoverCard, COMPOSITION_IDS |
| `scripts/lib/contentPrGate.js` | 記事の中身だけの PR を機械で判定する関門（純粋関数）。 | — |
| `scripts/lib/contentPrGateCommon.js` | 記事の PR の関門（contentPrGate.js）と、manifest の関門（contentPrGateManifest.js）が共有する下の部品（純粋… | readJpegSize, computeContentSha256, countInternalLinks, articleIdOf, MANIFEST_SCHEMA ほか15件 |
| `scripts/lib/contentPrGateEvaluate.js` | 記事の PR の関門の本体 evaluateContentPr（純粋関数）。fs・git・時計に触れない。 | evaluateContentPrWith |
| `scripts/lib/contentPrGateEvidence.js` | 記事の分析の証拠（data/analysis/articles/<id>/query.sql・result.json）の関門（純粋関数）。 | evidenceErrors, EVIDENCE_RE, EVIDENCE_ROLE |
| `scripts/lib/contentPrGateManifest.js` | 記事の PR の関門のうち manifest（docs/content-manifests/<id>.json）を見る部分（純粋関数。contentPrGate… | checkManifest, checkGateConfigChange |
| `scripts/lib/contentPrGatePosts.js` | 記事の PR の関門のうち、.md と JSON の対応・slug・featured の検査（純粋関数。contentPrGateEvaluate.js から使… | pairErrors, slugFeaturedErrors |
| `scripts/lib/contentPrGateText.js` | 記事の PR の関門の本文の検査（純粋関数）。生 HTML・「競艇」・内部リンク・判断が要る句・変えた行の取り出し・画像の参照。 | checkRawHtml, checkKyoteiMd, changedJsonStrings, changedMdLines, checkKyoteiJson ほか7件 |
| `scripts/lib/contentRevisionHistory.js` | sns_draftsの却下・修正依頼履歴（revision_reason_codes/revision_reason_freetext）を | getRecentRevisions, countReasonCodes |
| `scripts/lib/contentTopics/dailyResultSource.js` | ネタ供給モジュール: 成績（当日結果）。 | getCandidates, id |
| `scripts/lib/contentTopics/dataInsightSource.js` | ネタ供給モジュール: データ知見。 | getCandidates, recordUsage, id |
| `scripts/lib/contentTopics/humorSource.js` | ネタ供給モジュール: ゆるユーモア型。 | getCandidates, recordUsage, id |
| `scripts/lib/contentTopics/index.js` | ネタ供給モジュールのレジストリ。 | collectAllCandidates, topicSources |
| `scripts/lib/contentTopics/missingContentIndex.js` | AppRouter.jsx に新規追加されたルートのうち、対応する | checkMissingContentIndex |
| `scripts/lib/contentTopics/newFeatureSource.js` | ネタ供給モジュール: 新機能・既存機能の使い方紹介。 | getCandidates, recordLifehackUsage, id |
| `scripts/lib/contentTopics/triviaSource.js` | ネタ供給モジュール: 豆知識。 | getCandidates, recordUsage, id |
| `scripts/lib/contentTopics/venueCharacteristicSource.js` | ネタ供給モジュール: 会場特性。 | getCandidates, recordUsage, id |
| `scripts/lib/courseBaselineFacts.js` | ST 考察と逃げシミュレーションの基準（st_course_baseline・nige_second_by_course）の元を、facts から数える関数で得… | readCourseBaselines, ST_BASELINE_FN, NIGE_BASELINE_FN |
| `scripts/lib/courseDailyCountsJob.js` | 枠別のコース別成績の全国の行と枠なり進入率の比べる相手の、日ごとの数の表2つ（course_daily_counts・waku_nari_daily_count… | monthSpans, computeCourseDailyCounts, runCourseDailyCountsJob, COURSE_DAILY_RPC, COURSE_DAILY_MAX_SPAN_DAYS ほか2件 |
| `scripts/lib/courseEntryTendency.js` | 実進入コース（race_results.actual_course_1〜6、BOA-257）から選手の進入コース傾向を | actualCourseOf, isShiftedByAbsence, buildCourseEntryTendency, ACTUAL_COURSE_SELECT |
| `scripts/lib/dailyReconcile.js` | 日次の照合（N29、完了の定義Cの独立した突合先）の、突合の純関数。DB・取得先に接続しない。 | parseKDay, normalizeCombination, comparePayoutColumns, comparePayoutTable, compareCourses ほか4件 |
| `scripts/lib/dailyReconcileJob.js` | 日次の照合（N29、daily_reconcile）の共通ラッパ向けハンドラー（tasks.md T4b-21）。 | loadReconcileInputs, buildReconcileAlerts, updateHistory, runDailyReconcileJob, FINAL_ATTEMPT_MINUTES_OF_DAY ほか3件 |
| `scripts/lib/dataHealth/checks.js` | 汎用の日次監視（data_health、完了の定義C）の登録表。データセットごとに、次を宣言する。 | validateChecks, DEFAULT_THRESHOLD, DEFAULT_DAYS, DEFAULT_MIN_DENOMINATOR, NIGHTLY_FRESHNESS_CHECKS ほか3件 |
| `scripts/lib/dataHealth/checksValidate.js` | 登録表（checks.js）の整合性の検査の部品。どれも純関数で、違反の文の一覧（空なら正常）を返す。 | validateCommon, validateFreshnessCheck, validateCountCheck, validatePolicies |
| `scripts/lib/dataHealth/coverageSpec.js` | 存在充足率（完了の定義A）の指標と、その集計SQLの正本（data-health-report.js と、汎用の日次監視 | literalCoverageSlots, buildCoverageSql, buildMonthlySql, ALL_ODDS_COLUMNS, ODDS_FULL_GRID_SINCE ほか3件 |
| `scripts/lib/dataHealth/evaluate.js` | 汎用の日次監視（data_health）の判定（純粋関数。DB・時計・Slackに触れない）。 | weekdayOf, isDueToday, periodFor, evaluateCountCheck, evaluateEmptyTables ほか5件 |
| `scripts/lib/dataHealth/evaluateParts.js` | evaluate.js の部品（純粋関数。DB・時計・Slackに触れない）。通知文・鮮度の判定・件数の集計の部品を、 | rowStats, formatObserved, evaluateFreshnessCheck, formatBreach, sum |
| `scripts/lib/dataHealth/freshnessSql.js` | 鮮度・存在の項目（classification: freshness）。関数は { 項目のキー: { applicable, ok, observed } } … | NIGHTLY_FRESHNESS_ITEMS, MORNING_FRESHNESS_ITEMS |
| `scripts/lib/dataHealth/functions.js` | 汎用の日次監視（data_health）が呼ぶDB関数の定義（SQLの正本）。 | renderFunctionDdl, renderInlineSql, MAX_RANGE_DAYS, DATA_HEALTH_FUNCTIONS, functionByName ほか1件 |
| `scripts/lib/dataHealth/job.js` | 汎用の日次監視 data_health（完了の定義C）の実行。api/cron/data-health.js が、共通ラッパ | createRpcCaller, readDeliveredKeys, runDataHealthChecks, DATA_HEALTH_JOB, DATA_HEALTH_MORNING_JOB ほか3件 |
| `scripts/lib/dataHealth/jobParts.js` | job.js（runDataHealthChecks）の部品。関数の呼び出し計画・項目の判定・通知の候補・報告の組み立てを、 | planFunctionRanges, judgeCheck, countStatuses, callFunctions, TABLE_ROWS_FN ほか1件 |
| `scripts/lib/dataHealth/tableSql.js` | 空でないことを確認するテーブル（data_health_table_rows）。テーブルを足すときは、 | TABLE_ROWS_TABLES, SITE_FEEDBACK_BUSY_HOUR |
| `scripts/lib/dataHealth/workflowCoverage.js` | Environment prod-jobs を使う workflow（.github/workflows）の、data_health への登録の一覧。 | usesProdJobs, findCoverageProblems, WORKFLOW_EXCLUSIONS |
| `scripts/lib/dataReaders.js` | — | isSourceFile, pythonMentions, LEDGER_JSON, LEDGER_MD, EXTRA_FILE ほか1件 |
| `scripts/lib/dataReadersAccess.js` | — | stripSqlNoise, sqlTableRefs, relationAccess, functionAccess, resolveImport ほか3件 |
| `scripts/lib/dataReadersAst.js` | — | literalString |
| `scripts/lib/dataReadersLedger.js` | — | buildLedger, FORMAT |
| `scripts/lib/dataReadersMarkdown.js` | — | renderMarkdown |
| `scripts/lib/dataReadersSelect.js` | — | parseSelect, parseRestPath |
| `scripts/lib/dataReadersVisit.js` | — | isFixtureLike, extractAccesses |
| `scripts/lib/dateUtils.js` | 日付ユーティリティ（バックエンド用） | getTodayDateJST, getYesterdayDateJST, getDateDaysAgo, formatDateForUrl, parseDateArg ほか5件 |
| `scripts/lib/dbApplyClassifyParts.js` | scripts/lib/dbApplySql.js から移した、軽い／重い／止めるの判定（ADR-0097）の部品。1文の判定（classifyStatemen… | classifyStatement, destructiveTargets, backupEntry, missingBackupStops, statementStops ほか3件 |
| `scripts/lib/dbApplyDispatch.js` | db-apply の定期の突き合わせ（db-apply.yml の mode=reconcile）を Vercel Cron から起動する（ADR-0097、 | findRecentReconcileSuccess, createDbApplyDispatchRun, DB_APPLY_WORKFLOW, STALE_AFTER_MS, RESTART_AFTER_MS ほか1件 |
| `scripts/lib/dbApplyNameParts.js` | scripts/lib/dbApplySql.js から移した、SQL の名前の部品（識別子の正規表現・名前の正規化・括弧の深さ0での分割・ | canonName, splitTopLevel, disallowedCalls, isPiiColumn, columnsOfCreateTable ほか3件 |
| `scripts/lib/dbApplyRenderParts.js` | scripts/lib/dbApplySql.js から移した、job summary（renderSummary）の部品。冒頭コメントの確認の節の取り出し・ | extractConfirmationSections, longLineLines, confirmationLines, bodyLines, LONG_LINE_CHARS ほか8件 |
| `scripts/lib/dbApplySql.js` | 本番 DB 適用ワークフロー（.github/workflows/db-apply.yml）が、承認の前にマイグレーションを検査するための純粋関数。 | validateMigrationPath, splitStatements, inspectMigration, renderSummary, psqlArgs ほか8件 |
| `scripts/lib/dbApplySqlParts.js` | scripts/lib/dbApplySql.js から移した、SQL の字句の読み（splitStatements の1字句ずつ）・トランザクション制御と拒否… | extractTables, invisibleRejections, transactionShape, transactionRejections, scanStatements ほか10件 |
| `scripts/lib/dbReconcile.js` | 本番 DB の自動の適用（ADR-0097）で、次に当てるマイグレーションを選ぶための純粋関数。 | ledgerState, ledgerRowAddedAsUnapplied, evaluateCandidate, pickNext, isBusy ほか6件 |
| `scripts/lib/deployHookPolicy.js` | Vercel Deploy Hook を叩くかどうかの判定（BOA-361）。 | decideDeployHook, DEPLOY_HOOK_WINDOW_MINUTES |
| `scripts/lib/disqualifiedFinishMark.js` | BOA-582(2): 失格（Kファイルの成績コード S0〜S2）の艇の着欄（finish_mark）を、結果ページから決める（純関数）。 | buildDisqualifiedMarkRows, buildOfficialRowRows, DISQUALIFIED_MARKS, isDisqualifiedCode |
| `scripts/lib/e2eCoverageBuild.js` | 網羅のビルド（E2E_SOURCEMAP=1 の build:e2e）だけで、spec ごとに使った訳のキーと CSS のファイルを記録するための部品 | cssBoundaryMarker, cssMarkerName, i18nRecorderCode, e2eCoverageBuildPlugins, cssFilesOfCoverage ほか2件 |
| `scripts/lib/e2eCoverageMap.js` | E2E の「spec → 動いた src のファイル」の表（毎晩の全件で作る。docs/design/ci-minutes-reduction/design.m… | lineStartsOf, offsetToPosition, normalizeSource, coveredSources, parseCoverageRows ほか3件 |
| `scripts/lib/e2eInventory.js` | e2e の棚卸し（消す候補を出す報告）の判定。純粋な関数だけ。読み取り専用で、試験は消さない。 | countTests, testTitles, analyzeSpec, findMissingRefs, inventory ほか2件 |
| `scripts/lib/e2ePrereleaseShadow.js` | 配備の前の全件 E2E（release_pre_e2e、shadow）を定時ごとに数える純関数（docs/design/e2e-selected-scope/d… | slotAfter, preReleaseSha, testKey, summaryTests, shadowRows ほか2件 |
| `scripts/lib/e2eSelect.js` | e2eSelect.js - PR の差分から、流す E2E の spec を選ぶ（範囲 selected、docs/design/e2e-selected-s… | nodeSrcSpecifiers, selectE2eSpecs, MAX_MAP_AGE_MS, MAX_SELECTED_RATIO |
| `scripts/lib/e2eSelectInputs.js` | e2eSelectInputs.js - 選ぶ関数（./e2eSelect.js の selectE2eSpecs）に渡す材料を、作業の木から集める（設計 do… | listSpecs, gatherSelectInputs, MUST_RUN |
| `scripts/lib/e2eSelectionGate.js` | e2eSelectionGate.js - 手のマージ（guard-pr-merge.js）で、PR の E2E が足りる範囲を流したかを確かめる（設計 doc… | judgeE2eSelection, guardIo, loadCiSelection, reselect, expectedShardCount ほか3件 |
| `scripts/lib/erDiagramFromDdl.js` | docs/db-migration/ のSQL DDLからmermaid erDiagramを機械的に導出する。 | parseTablesFromSql, findLinkedMigrations, buildMermaidErDiagram, DB_MIGRATION_DIR, DESIGN_DIR |
| `scripts/lib/eveDeadlinesJob.js` | 前夜の締切予定（eve_race_deadlines、マイグレーション202、BOA-1282）の共通ラッパ向けハンドラー2つ。 | isFinalRound, readExpectedVenues, readEveRows, buildEveRows, nameTargets ほか8件 |
| `scripts/lib/eveDeadlinesRows.js` | 前夜の締切予定（eveDeadlinesJob.js）の純な部分: 書く行・優勝戦の判定・raceindex の振り分け・通知・戻り値。 | eveIsFinal, eveRow, isSameEveRow, parseVenueIndex, acceptVenueIndex ほか4件 |
| `scripts/lib/exhibitionDeadlineSync.js` | — | planDeadlineUpdatesFromFetched, syncDeadlinesFromFetched, shouldSyncDeadlines |
| `scripts/lib/exhibitionJobParts.js` | scrape-exhibition-data.js の部品。公式ページの解析結果から展示の行を組み立て、 | toLegacyExhibition, upsertExhibitionRows, groupTargetsByVenue, absorbVenueResults, markHaveData ほか4件 |
| `scripts/lib/exhibitionRunForRaces.js` | — | fetchExhibitionDetailed, runForRaces, updateRaceConditionsWeather |
| `scripts/lib/exhibitionTopFacts.js` | 展示1位の前集計（exhibition_time_top_stats）の元の読み。run_facts・race_facts（ADR-0113）から、古い読み | rank1RowsFromFacts, fetchExhibitionTopInputsFromFacts |
| `scripts/lib/factsRacerGucRules.js` | facts の表の絞りの設定（boatai.facts_racer_id）を立てる道が get_racer_runs だけかを、SQL の文で照らす規則（ADR… | stripComments, splitTopLevel, statementErrors, racerRunsErrors, checkSql ほか2件 |
| `scripts/lib/factsWindowGuard.js` | 前集計の書き手が race_facts（ADR-0113）から数える前の歯止め（レーン F、#3588 §7）。 | assertFactsCoverWindow, checkFactsCoverWindow, checkRunFactsCoverWindow |
| `scripts/lib/fakeSupabaseClient.js` | 検証用の偽のSupabaseクライアント（メモリ上のテーブル。DB・ネットワークに接続しない）。 | fakeClient |
| `scripts/lib/fanPeriodJob.js` | 期別成績（fan、racer_period_stats）の定期取り込み。共通ラッパ向けハンドラー（api/cron/fan-period.js）。 | fanIdEndedBefore, periodOfFanId, daysSincePeriodEnd, fanRawPath, runFanPeriodJob ほか2件 |
| `scripts/lib/fanPeriodParser.js` | 公式「レーサー期別成績」ファイル（fan）の全項目パーサー（純関数。ネットワーク・DB・fsに触れない） | parseFanId, fanIdOf, buildFanUrl, fanArchiveRelPath, listFanIds ほか14件 |
| `scripts/lib/fanPeriodRows.js` | fan中間形式（fan-period/v1）→ DBの行への変換（純関数） | courseColumns, buildStatsRows, buildProfileSyncRows, FAN_TABLES, STATS_COLUMNS ほか1件 |
| `scripts/lib/fortuneTelling/index.js` | 4占術の共通インターフェース | FORTUNE_SYSTEMS |
| `scripts/lib/fortuneTelling/kyuseiKigaku.js` | 九星気学（本命星 + 年盤） | calculateScore |
| `scripts/lib/fortuneTelling/rokuseiSenjutsu.js` | 六星占術（運気リズム） | calculateScore |
| `scripts/lib/fortuneTelling/sexagenaryCycle.js` | 六十干支（日柱）の共通計算ロジック | getDayGanzhiIndex, getGanzhiLabel, STEMS, BRANCHES |
| `scripts/lib/fortuneTelling/shichuSuimei.js` | 四柱推命（日柱まで。時柱は出生時刻不明のため省略、spec.md準拠） | calculateScore |
| `scripts/lib/fortuneTelling/westernAstrology.js` | 西洋占星術（太陽星座ベースのトランジット計算） | calculateScore |
| `scripts/lib/ga4MeasurementBreaks.js` | GA4 の計測方法が変わった日（この日の前後で PV を比較してはいけない日）の一覧と、 | ga4PvBreaksWithin, formatGa4PvBreakNotice, GA4_PV_BREAKS |
| `scripts/lib/gamagoriCommentParser.js` | 蒲郡の公式サイトの「全選手コメント＆モーター評価」のデータ JS のパーサー（純関数。取得・DB に触れない） | buildGamagoriJsUrls, parseGamagoriCommentJs, parseGamagoriMotorJs, GAMAGORI_PARSER_VERSION, GAMAGORI_STATUSES |
| `scripts/lib/ghaSkipGate.js` | GitHub Actions 側の取得を止める判定（フェイルセーフ付きSKIP。自動フェイルオーバー）。 | evaluateJobHealth, decideFromRows, createRestJobStateClient, shouldSkipOnGha, isGhaFetchStopped ほか4件 |
| `scripts/lib/googleServiceAuth.js` | Googleサービスアカウント認証の共通ヘルパー（BOA-139） | getGoogleAuthClient |
| `scripts/lib/growth/adsenseDaily.js` | AdSense Management API v2 の日別の売上と表示（サイト全体と広告ユニット別）を取り、adsense_daily.json の中身にする。 | adsenseRange, reportParams, toRows, resolveAccount, collectAdsense ほか6件 |
| `scripts/lib/growth/cohortRetention.js` | 新規コホートの再訪（D1・D7）の取得と集計の部品。google-detail-collect.js が毎朝使う（OD-01 の価値の指標、2026-12-02… | cohortDates, cohortRequest, toCohortDays, weekStart, weeklyRetention |
| `scripts/lib/growth/ga4Breakdown.js` | GA4 の日別の内訳の要求（google-detail-collect.js が ga4_breakdown.json に書く）。純関数だけ。 | ga4BreakdownQueries, breakdownWindow |
| `scripts/lib/growth/ga4Daily.js` | GA4 の日別の PV（screenPageViews＝page_view の数）と google の自然検索の着地 sessions を取る要求と、週の行を組… | ga4DailyQueries, pageTypeOf, weekWindows, change, pvWeekLines ほか2件 |
| `scripts/lib/growth/ga4DailyStore.js` | GA4 の日別（チャネル別の PV・sessions・ユーザー、ページの型ごとの PV、google の自然検索の着地）を growth_ga4_daily の… | storeQueries, toRows, otherRows, planDay, fetchRange ほか8件 |
| `scripts/lib/growth/ga4Paths.js` | 入口からの動き（検索で来た人がどの型のページへ移るか）の GA4 の要求と、行をページの型に畳む純関数 | ga4PathsQueries, pathsChunks, typeOfPath, typeOfReferrer, foldPart ほか6件 |
| `scripts/lib/growth/gscDaily.js` | Search Console の日別の明細（query × page × date）を growth_gsc_daily の行にする（BOA-1706、hq 閉… | ptToday, windowDates, toRows, chunk, canPrune ほか13件 |
| `scripts/lib/growth/gscPageDaily.js` | Search Console の date × page だけの取得（匿名化された語も入るページの合計）と、補充（バックフィル）の道具 | fetchPageDay, toPageRows, isMissingTable, missingTableMessage, assertPageTableExists ほか6件 |
| `scripts/lib/growth/localInspection.js` | URL 検査（索引の状態・Google が選んだ正規ページ）を手元の JSON に取る部品（google-detail-collect.js が使う。Supab… | planLocalInspections, mergeSnapshot, previousDates, canonicalMismatches, readPreviousSnapshot ほか2件 |
| `scripts/lib/growth/localSheetSource.js` | seo-morning-sheet の「手元の JSON」の読み口（--local-dir）。Supabase の鍵を置かずに回すための入口。 | parseRows, readRowsFile, localSource, sourceFromRows |
| `scripts/lib/growth/morningSheet.js` | SEO の朝の1枚の組み立て（SEO データの輪 PR6。設計 seo-data-loop-design §2・§4・§5）。 | freshnessReport, positionBand, buildSignals, ticketTemplate, articleLines ほか4件 |
| `scripts/lib/growth/seoDetect.js` | 察知の純関数（SEO データの輪 PR3。設計 seo-data-loop-design §4）。 | normalizePage, weightedPosition, classifyIntent, isSeasonalTerm, isEventDriven ほか7件 |
| `scripts/lib/growth/seoEffect.js` | 効きの測りの純関数（SEO データの輪 PR4。設計 seo-data-loop-design §5）。 | sumWindow, baselineBand, deploySlotOf, cannotSeparate, dueCheckpoints ほか4件 |
| `scripts/lib/growth/sitemapInspection.js` | sitemap.xml から URL Inspection の検査の一覧を作る純関数（コアアップデートからの回復 打ち手 D、索引の数を毎日測る）。 | parseSitemapLocs, buildInspectionTargets, dueWeekly, planSitemapInspections, readRecentWeekly ほか6件 |
| `scripts/lib/growth/urlInspection.js` | URL Inspection（索引の状態）の取得の部品（SEO データの輪 PR5。設計 seo-data-loop-design §3.1・§5）。 | latestDueCheckpoint, pendingInspections, canonicalOk, toInspectionRow, indexStatusOf ほか8件 |
| `scripts/lib/growth/visitDay.js` | 再訪の基準値（戦略4、docs/proposal/pv-goal-strategy-2026-11.md の4）の取得の部品。google-detail-col… | visitDayQuery, visitDayWindow, toVisitDayRows, mergeLedger, writeLedger ほか2件 |
| `scripts/lib/harville.js` | — | — |
| `scripts/lib/hitCalculator.js` | 的中判定ユーティリティ | buildPredictionHitUpdate, calculateHits, isWinHit, isTrifectaHit, isTrioHit ほか3件 |
| `scripts/lib/inCaution.js` | BOA-822 イン崩れ注意度: 朝の生成（generate-unified-predictions.js）がレースごとの値を決める純関数。 | toInCautionRates, computeInCaution |
| `scripts/lib/inCautionHealth.js` | BOA-822 イン崩れ注意度の監視（tasks 12、plan §9。完了の定義C）。DB は読み取りだけ。 | evaluateInCautionTable, evaluateInCautionToday, readInCautionTable, readInCautionToday, runInCautionHealth ほか1件 |
| `scripts/lib/indexNow.js` | IndexNow（Bing など、IndexNow を読む検索エンジンへ「更新した URL」を知らせる。仕様: https://www.indexnow.org… | parseSitemap, pickChangedUrls, createIndexNowRun, INDEXNOW_ENDPOINT, SITE_HOST ほか5件 |
| `scripts/lib/isDirectRun.js` | そのモジュールが `node <path>` で直接実行されたかを判定する。 | isDirectRun |
| `scripts/lib/isotonic-regression.js` | — | IsotonicCalibrator |
| `scripts/lib/jobWatch.js` | 定期の job の見張り（.github/workflows/job-watch.yml、ADR-0097 の追記「定期の job の見張り」）の純粋関数。 | classifyLog, classifyFailedJobs, jobTimeouts, cancelledByTimeout, secretsOutsideCanary ほか14件 |
| `scripts/lib/kbArchiveBoundary.js` | K/B の長期アーカイブ（kb_archive_*）と本体テーブル（races ほか）の境目の日。 | MAIN_TABLES_START, KB_LAST_DATE, KB_FIRST_DATE |
| `scripts/lib/kbArchiveRows.js` | K/B中間形式（kb-day/v1）→ アーカイブ表（kb_archive_*）の行への変換 | raceTimeToSeconds, classifyStage, buildArchiveRows, KB_ARCHIVE_TABLES |
| `scripts/lib/kbBackfillPlan.js` | kb（公式の成績・番組のアーカイブ）の取得の計画の純粋関数（日付の列・取得の窓・応答の分類・計画と見積り）。 | jstToday, parseWindow, inWindow, windowDayKey, classifyResponse ほか3件 |
| `scripts/lib/kbFileParser.js` | 公式ダウンロードデータ（Kファイル=競走成績、Bファイル=番組表）の全項目パーサー | buildKbUrl, kbArchiveRelPath, decodeLzhText, decodeLzhBytes, classifyKFileVenues ほか6件 |
| `scripts/lib/kbFileParserB.js` | — | parseBText |
| `scripts/lib/kbFileParserK.js` | — | parseKText |
| `scripts/lib/kbFileParserText.js` | — | PENDING_MARKER |
| `scripts/lib/kbGapFill.js` | K/Bファイル（kb-day/v1。kb-backfill.js parse の出力）から、本体テーブルの欠落を補う行を作る（純関数）。 | assertColumnSet, buildStartTimingRows, buildMissingBoatRows, buildExhibitionRows, normalizeKStage ほか7件 |
| `scripts/lib/kbResultsBackfillRows.js` | K/Bアーカイブ（kb-day/v1、scripts/lib/kbFileParser.js）から race_results の欠損行を | classifyMissingResult, buildRaceFactsForDay, buildRaceResultRow, MISSING_STATUS |
| `scripts/lib/kelly-criterion.js` | — | kellyFraction, halfKelly, quarterKelly |
| `scripts/lib/kfileParser.js` | 公式成績ファイル（Kファイル）のダウンロード・解凍・パース（BOA-257） | fetchKFileText, parseKFileText, parseKFileRankings, _internal |
| `scripts/lib/kfileSync.js` | — | syncOfficialFinishCodeFromKFile, syncKFileForDate, KFILE_SYNC_LOOKBACK_DAYS |
| `scripts/lib/kfileSyncCourse.js` | — | syncActualCourseFromKFile, syncRank456FromKFile |
| `scripts/lib/latestByRaceId.js` | 行の配列から、IDフィールド（既定はrace_id）ごとにタイムスタンプフィールド | latestByRaceId |
| `scripts/lib/launchChromium.js` | Chromium の起動（ビルド時の AI スナップショット scripts/generate-ai-snapshots.js と、 | installJapaneseFont, reapChromium, cleanTmpLeftovers, launchChromium, JAPANESE_FONT ほか1件 |
| `scripts/lib/linearCloseMerged.js` | マージした PR に紐づく Linear の票を閉じてよいかの判定（純関数、BOA-1711、hq 閉鎖 R7）。 | ticketsFor, countTickets, decide, PARTIAL_RE, MANY |
| `scripts/lib/linearIssueGate.js` | Linear の起票の前に、未アーカイブのチケット数を数えて上限の手前で止める（hq 台帳 PL48、2026-10-20）。 | countActiveIssues, issueGateDecision, gateBlockedMessage, assertCanCreateIssue, slackNotifierFromEnv ほか5件 |
| `scripts/lib/liveOdds.js` | オッズのライブ取得（BOA-487）の純粋部分。api/odds/live.js から使う。 | validateLiveOddsQuery, isCanonicalLiveOddsSearch, liveOddsUrl, parseLiveOddsPage, badRequestResponse ほか11件 |
| `scripts/lib/meetBoundaries.js` | 節（開催）の切り出しと、全レースの一括取得。 | buildMeets, fetchAllByRaceId |
| `scripts/lib/mergeOrder.js` | マージ順の台帳。「PR 901 は 902 のマージ後に」という順序を、並行セッションのオーケストレーションが | ledgerPath, parseLedger, readLedger, writeLedger, prerequisitesOf ほか3件 |
| `scripts/lib/migrationSql.js` | docs/db-migration/ の番号 n のマイグレーションの SQL を読む（PGlite の試験で当てるため）。 | migrationSql |
| `scripts/lib/monthlyScheduleParser.js` | 月間スケジュール（boatrace.jp race/monthlyschedule）の全項目パーサー（純関数。ネットワーク・DB・fsに触れない） | buildMonthlyScheduleUrl, parseYm, listYms, parseMonthlySchedule, mergeMonthlySchedules ほか8件 |
| `scripts/lib/moriartyBetJudge.js` | モリアーティの推奨（bet_recommendations.reasons）の照合のうち、3連単・3連複の部分（純粋関数）。 | judgeThreeBoatBet |
| `scripts/lib/morningDigestFetch.js` | generate-morning-digest.js から字のまま移した DB の読み（ページング・レース・出走表・モーター・選手の成績・基準・コース別1着率・… | fetchMotorRaceCounts, fetchCourseWin |
| `scripts/lib/morningDigestParts.js` | generate-morning-digest.js の純粋な部品（DB に触らない）。 | baselineKey, inCautionColumns, lookupBaseline, buildMetricRow, sectionRow ほか7件 |
| `scripts/lib/morningDigestSummary.js` | generate-morning-digest.js のまとめの部品（DB に触らない）。 | rankRows, motorTargetsOf, logMotorSummary, logSectionSummary, buildDayRow ほか9件 |
| `scripts/lib/motorPretestCoverage.js` | 前検タイムの定期取得（motorPretestJob.js）の純関数: 取得の窓の日付・会場ごとの充足の引き継ぎと集計・last_report の形。 | fetchWindow, mergeCoverage, coverageSummary, reportCoverage |
| `scripts/lib/motorPretestJob.js` | 前検タイム・節時点のモーター/ボート2連対率（N23、motor_pretest_stats）の共通ラッパ向けハンドラー（tasks.md T4b-20）。 | fetchMotorPretest, findMotorPretestDriftAlerts, buildCoverageAlerts, runMotorPretestJob, MOTOR_PRETEST_CONCURRENCY ほか3件 |
| `scripts/lib/motorPretestParser.js` | 公式のモーター抽選結果・前検タイム（boatrace.jp race/rankingmotor）のパーサー（純関数。DB・取得先に接続しない） | buildMotorPretestUrl, readHeaderLabels, competitionRanks, parseMotorPretestHtml, MOTOR_PRETEST_PARSER_VERSION ほか1件 |
| `scripts/lib/motorPretestRows.js` | 前検タイム（N23、motor_pretest_stats）の、行の組み立て・期待件数の算出・書き込み。 | buildMotorPretestRows, writeMotorPretestRows, loadExpectedRacers, summarizeVenueCoverage, MOTOR_PRETEST_TABLE ほか1件 |
| `scripts/lib/oddsPageFetch.js` | レース前オッズの取得（scrape-odds.js から分けた部分）: オッズページの URL・取得と待ち合わせ・単勝と3連単の読み。 | fetchOddsDetailed, fetchOddsForRace, defaultFetch |
| `scripts/lib/oddsPageParse.js` | オッズページの読み（scrape-odds.js から分けた純粋関数）: 単勝・複勝・3連単・全通り系・race_odds の基本の行。 | scrapeWinOdds, isWinOddsUnpublished, scrapePlaceOdds, topTrifectaByOdds, parseFullOddsCombinations ほか3件 |
| `scripts/lib/oddsParser.js` | boatrace.jp オッズページの共通パーサー | parseOddsTable, parseTrifectaAll, parseTrioAll, parseRangeOddsValue, parseExactaAll ほか4件 |
| `scripts/lib/oddsRows.js` | レース前オッズの行の組み立て（scrape-odds.js から分けた純粋関数）: 取得の対象・全通り系の補い・ウィンドウの行・1件の結果。 | pickFallbackPatches, missingFullKeysByRace, collectOddsTargets, buildFullOddsRows, groupFullOddsBySignature ほか11件 |
| `scripts/lib/oddsRunForRaces.js` | レース単位のオッズ取得と race_odds への書き込み（runForRaces と、その再試行・窓の補いの部品）。 | runForRaces |
| `scripts/lib/officialFinishCode.js` | 公式の成績コード（Kファイルの着順欄。01〜06・F・L0・L1・K0・K1・S0・S1・S2 等）を、 | buildOfficialFinishCodeRows, OFFICIAL_FINISH_CODE_COLUMN |
| `scripts/lib/openingDayBackfill.js` | 節の初日の欠落（racesに1行も無い会場日）を、公式サイトの過去日ページから補うCLI | parseOnly, selectTargets, buildRaceRows, createThrottledFetch, tallyOutcomes ほか10件 |
| `scripts/lib/optionalColumns.js` | 「マイグレーション未適用のDBでも壊れない」書き込みの共通処理 | isColumnMissingError, stripColumns, createOptionalColumnState, upsertWithOptionalColumns |
| `scripts/lib/outcomeDistribution.js` | 出目分布（3連単の出現パターン）の会場別集計。純粋関数（DBに触れない）。 | hasThreePlaced, aggregateOutcomeDistribution, TRIFECTA_PAYOUT_COLUMN |
| `scripts/lib/outerAlertHistoryChunks.js` | 選手の履歴の集計 RPC（outer_alert_racer_history）を、人数で分けて呼ぶ部品。朝の入力（scripts/ml/outer_alert/… | historyGroups, callInChunks, RPC_CHUNK, FIRST_GROUPS, chunksOf ほか1件 |
| `scripts/lib/outerAlertLive.js` | 締切前の再予想（5・6号艇アラート、ADR-0117）の Vercel Cron の本体。2分ごとに今日のレースを見て、6艇の展示がそろい | supabaseIo, raceState, createOuterAlertLiveRun, runOuterAlertLive |
| `scripts/lib/outerAlertLiveModels.js` | 締切前の再予想（5・6号艇アラート、ADR-0117）の木7本（LightGBM の dump_model() の JSON）を、manifest の sha2… | compileVerified, liveModelsFrom, readLiveModelsDir, sha256 |
| `scripts/lib/outputEscape.js` | XML のテキスト・引用符付き属性に使う。URL の連結後に呼ぶ。 | escapeXml, sanitizeLlmsLinkText |
| `scripts/lib/ownerApprovalFind.js` | オーナーの言葉（質問カードの答えと、手で打った文）を、会話記録（jsonl）から読み出す純関数。 | rowOf, parseApprovalRows, mentionsPr, filterRows, formatRow ほか2件 |
| `scripts/lib/pageHtmlPurge.js` | /api/page-html の CDN の HTML を、入力が変わったときだけ札で捨てる（docs/design/raw-html-body/design.… | inputsFingerprint, decidePurge, readInputs, createPageHtmlPurgeRun, PURGE_TAG |
| `scripts/lib/parametric-calibration.js` | — | solveLinear, PlattCalibrator, BetaCalibrator, OddsAwareCalibrator |
| `scripts/lib/payoutCalculator.js` | 配当・回収率ユーティリティ | calculateRecoveryRate, getTrifectaKey, getTrioKey, calculateHitRate, payoutToRecoveryRate ほか1件 |
| `scripts/lib/pcexpect/scrape.js` | 公式サイトのコンピュータ予想（pcexpect）の取得・解析・external_predictions への upsert（runForRaces）。 | buildUrl, fetchHtml, parsePcexpect, computePcexpectDigest, runForRaces |
| `scripts/lib/pgReadClient.js` | 本番の読み取り専用ロール claude_ro（ADR-0096）で、supabase-js の読みの形（from().select().gte()…range(… | pgReadClient, beginReadOnly, openRoReadClient |
| `scripts/lib/pitReportJob.js` | ピットレポート（選手コメント）の取得ジョブ（BOA-379、docs/design/pit-comments/plan.md）。 | buildPitReportUrl, fetchPitReportHtml, processPitReportRace, createPitReportSlotHandler, createPitReportStore ほか3件 |
| `scripts/lib/pitReportParser.js` | 公式のピットレポート（boatrace.jp race/pitreport）のパーサー（純関数。DB・取得先に接続しない） | splitConfidence, parsePitReportHtml, PIT_REPORT_PARSER_VERSION, PIT_REPORT_STATUSES |
| `scripts/lib/pitReportRows.js` | ピットレポートの解析結果（pitReportParser.js）から、DBへ書く行・スロットの結果（outcome）・ | isPitReportCandidate, pendingRetrySec, outcomeForStatus, computeContentHash, buildPitReportRows ほか5件 |
| `scripts/lib/pitReportSchema.js` | ピットレポートの保存先（マイグレーション085: race_pit_reports・race_pit_comments）が、接続先のDBに | detectPitReportSchema, clearPitReportSchemaCache, PIT_REPORT_TABLES, PIT_SCHEMA_CACHE_TTL_MS |
| `scripts/lib/pitReportWrite.js` | ピットレポート（pitReportJob.js の processPitReportRace）の、解析結果の読みと live の書き込み。 | readParsedPitReport, settlePartial, writePitReportLive, failure |
| `scripts/lib/placementDistribution.js` | 2着・3着のコース別統計分布 | getPlacementBaseline, PLACEMENT_DISTRIBUTION, GLOBAL_PLACEMENT_AVERAGE |
| `scripts/lib/pointRankFetch.js` | — | — |
| `scripts/lib/pointRankJob.js` | 得点率（B2、racer_series_points）の共通ラッパ向けハンドラー（tasks.md T4b-12-1、plan.md §4.3）。 | isLastChanceForPending, runPointRankJob, POINT_RANK_CONCURRENCY |
| `scripts/lib/pointRankJobParts.js` | scrape-point-rank.js の純粋な部品（DB に触らない）。 | isTableExpected, judgeVenue, buildVenueGrades, buildVenueLastRaces, buildSeriesPointRows ほか10件 |
| `scripts/lib/pointRankParser.js` | boatrace.jp 得点率一覧ページ（pointrank）の共通パーサー | parsePointRankTable, parseHayamiSeriesDay, parsePointRankAsOf, parseHayamiRaceNumber |
| `scripts/lib/pointRankRun.js` | — | run |
| `scripts/lib/popularityFinishDistributionJob.js` | 全国の「締切時の単勝の人気×枠番→着順」の数（popularity_finish_distribution、マイグレーション 220）を毎晩数え直す | jstDate, windowEndViolation, sumCells, buildRows, collectMonths ほか6件 |
| `scripts/lib/prShape.js` | PR の差分の形の機械の検査（symlink・submodule・LFS・バイナリ・.gitattributes・上限超え）。純粋関数。 | mechanicalRejections, parseRawDiff, patchOf, isAllowedMedia, isHarmlessNoBody ほか2件 |
| `scripts/lib/preRaceRows.js` | 出走表・直前情報の全項目の解析結果（scripts/lib/raceListParser.js・beforeInfoParser.js）から、DBへ書く行を作る | formatJstHm, buildRaceEntryRows, buildRaceConditionRow, buildExhibitionRows, planDeadlineUpdates |
| `scripts/lib/preRaceSchema.js` | 出走表・直前情報の新しい列（マイグレーション081・082）が、接続先のDBに適用済みかの判定 | PRE_RACE_SCHEMA_TARGETS, detectPreRaceSchema, clearPreRaceSchemaCache, PRE_RACE_OPTIONAL_COLUMN_GROUPS |
| `scripts/lib/preciousPaths.js` | gitに入らない「取り直しが高くつくデータ」の置き場所。 | PRECIOUS_PATHS, BACKUP_DIR_FROM_HOME |
| `scripts/lib/predictionHitFix.js` | — | fixMissingHitFlags |
| `scripts/lib/predictionOddsDerive.js` | 買い目オッズ（prediction_odds）を、予想の買い目（predictions）と、オッズの最新スナップショット | trioKeyOf, buildPredictionOddsRow, percentDiff, percentileOf, summarizePredictionOddsDiff ほか2件 |
| `scripts/lib/predictionRaceBuild.js` | — | getTop3FromPattern, calculateConfidence, generateRaceId, standardPickStrengths, safeBetPickStrengths ほか9件 |
| `scripts/lib/predictionRaceFetch.js` | — | fetchVenueWinRates, fetchRacerStats, selectByRaceIds, groupRowsByRaceId, entriesToRacers ほか4件 |
| `scripts/lib/predictionRefresh.js` | 予測の再計算（predictions のリフレッシュ）を、どこが・いつ起動するかの方針（案1、BOA-353 T4b-03、 | isRefreshOnVercelEnabled, isOddsRefreshSkippedOnGha, isOddsSkippedOnGha, collectGhaRefreshRaceIds, refreshAfterExhibition ほか1件 |
| `scripts/lib/predictionRefreshSteps.js` | — | resolveRefreshOptions, logRefreshStart, logRefreshDryRun, volatilitySummary, logVolatilityUpdateError ほか11件 |
| `scripts/lib/predictionRun.js` | 予想の生成と再計算の本体（generateAndWriteFromRacesData・mainRefresh）。scripts/daily/generate-p… | mainRefresh, generateAndWriteFromRacesData |
| `scripts/lib/predictionScoring.js` | — | turnWinnerBonus, calculateTurnBonus, calculateExhibitionBonus, calculateStandardScoreV2, calculateSafeBetScore ほか3件 |
| `scripts/lib/predictionVolatility.js` | — | calculateStdDev, volatilityWeights, volatilityFactorWinRate, volatilityFactorAvgST, volatilityFactorNige ほか5件 |
| `scripts/lib/predictionWriteRows.js` | — | convertWindDirection, upsertRacesRows, buildEntryRow, buildEntryRows, upsertEntryRows ほか10件 |
| `scripts/lib/predictionWriteSteps.js` | 予想の書き込みの段（writeToSupabase・buildRacesRow）と再計算の荒れ度の更新の計画・dry-run の表示。 | — |
| `scripts/lib/previewSnapshotPlan.js` | ブログ記事・翻訳記事・ブログ一覧のボット向けスナップショットを、このビルドで作るか（Vercel の費用、2026-11-05、ADR 0032 追記）。 | planBlogSnapshots, PREVIEW_BOT_HTML_MARKER |
| `scripts/lib/raceCancellation.js` | — | confirmCancellationsForRaceIds, clearCancellationsWithResults, clearCancellationsWithResultsInRange |
| `scripts/lib/raceConditionsWriter.js` | race_conditions への書き込み（気象列を含む）の共通処理（BOA-358） | isObservedAtColumnMissing, upsertRaceConditions, OBSERVED_AT_COLUMN |
| `scripts/lib/raceEntriesKbRestore.js` | 出走表（race_entries）の複製汚染を、公式Bファイル（番組表）から復元するための純粋関数（BOA-422） | indexBEntriesByRace, compareRace, buildRestoredRow, buildRestorePlan, COLUMNS_FROM_B ほか4件 |
| `scripts/lib/raceFactsKb.js` | kb_archive_*（K/B ファイル、〜2025-12-02）の1レースから、race_facts・run_facts の行を組み立てる（ADR-0113… | seriesFinder, racerIdsOf, fieldGenderOf, finishOrderOf, buildKbRaceFact ほか5件 |
| `scripts/lib/raceFactsKbJob.js` | kb 層の facts の行（race_facts・run_facts の era='kb'）を、kb_archive_* から半月ずつ組み立てて書く流れ（AD… | staleKeysOf, overrideMapsOf, buildWindowRows, runKbFacts |
| `scripts/lib/raceFactsMain.js` | 本体の表（races・race_entries・race_results・race_start_timings・exhibition_data・race_con… | mainGradeOf, conditionSourceOf, buildMainRaceFact, buildMainRunFacts |
| `scripts/lib/raceFactsMainJob.js` | facts の main 層（race_facts・run_facts の era='main'、2025-12-03〜）を本体の表から組み立て直す Cron … | windowsFor, judgeRangeOf, buildMainWindowRows, runRaceFactsMainJob, loadRacerSex ほか4件 |
| `scripts/lib/raceFactsWrite.js` | facts の表（race_facts・run_facts、ADR-0113）の1つの窓を書く（kb 層の CLI scripts/maintenance/ra… | writeFactsWindow |
| `scripts/lib/raceIndexParser.js` | 公式の raceindex（/owpc/pc/race/raceindex?jcd=VV&hd=YYYYMMDD、会場の1日のレース一覧）の解析（BOA-128… | parseRaceIndex, raceIndexProblems, isLastDayLabel, isFinalRaceName |
| `scripts/lib/raceIndicatorData.js` | データ出走表11指標のデータ取得（AI予想モデル大規模改修 Task6a） | fetchStPredictability, fetchReturnRate, fetchTechniqueProfile, fetchExhibitionTrend, fetchRacerForm ほか1件 |
| `scripts/lib/raceInfoAccumulate.js` | レース情報の集計（update-race-info.js から分けた純粋関数）: 取得の結果を、書く行（中止・締切・条件・出走表）にためる・ | createAccumulator, accumulateRaceInfo, assertRaceInfoRunArgs, applyFetchedRaceInfo, parsedRaceOutcome |
| `scripts/lib/raceInfoFetch.js` | 出走表・直前情報の取得（update-race-info.js から分けた部分）: racelist・beforeinfo を取って読む。 | fetchRaceInfoDetailed, fetchRaceInfo, fetchRaceInfos, defaultFetch |
| `scripts/lib/raceInfoRunForRaces.js` | — | runForRaces |
| `scripts/lib/raceInfoWrite.js` | レース情報の書き込みの部品（update-race-info.js の flushRaceInfo から分けた）: races の列の更新の繰り返し・ | updateRacesEach, conditionGroups, planRacesGrade, racesUpdates, writeCounters ほか2件 |
| `scripts/lib/raceLabelsFromPage.js` | 直前情報のページの札（安定板使用等）を race_conditions.race_labels に足す | mergeRaceLabels, addRaceLabels |
| `scripts/lib/raceListParser.js` | 公式の出走表ページ（boatrace.jp racelist）の全項目パーサー（純関数。DB・取得先に接続しない） | scrapeSeriesDay, scrapeRaceMeta, parseDeadlines, parseRaceListDocument, parseRaceListPage ほか1件 |
| `scripts/lib/raceNoticesFetch.js` | — | createInformationFetcher |
| `scripts/lib/raceNoticesJob.js` | レース特記事項（A5、race_special_notes）の共通ラッパ向けハンドラー（BOA-353 T4b-11-1、plan.md §2.2）。 | runRaceNoticesJob, RACE_NOTICES_CONCURRENCY |
| `scripts/lib/raceNoticesParse.js` | — | resolveRaceDate, parseAccidentRow, parseEquipmentChangeRow, parseAbsenceRow, parseInformationHtml |
| `scripts/lib/raceNoticesRows.js` | — | collectVenueResults |
| `scripts/lib/raceNoticesRun.js` | — | run |
| `scripts/lib/raceOutcomeFilters.js` | 不成立（race_status='no_race'）のレースを集計から外すための共通の部品（BOA-545）。 | isNoRaceResult, placedRanks, NOT_NO_RACE_FILTER |
| `scripts/lib/raceResultAudit.js` | 既存の race_results の誤り（Q6: 返還・不成立の払戻¥100、非完走艇の着順）を特定する純関数群。 | analyzeRaceFromDb, parseRaceId, summarizeDbFindings, isRefundedKFinish, kDayToRaceFacts ほか4件 |
| `scripts/lib/raceResultFix.js` | 既存の race_results の誤り（Q6）を、公式の結果ページの再取得で修正するための計画づくりと書き込み。 | buildFixPlan, applyFixPlan, FIX_RESULT_COLUMNS, FILL_ONLY_COLUMNS, FIX_EXTRA_COLUMNS |
| `scripts/lib/raceResultPage.js` | 結果ページ（raceresult）の取得・解析と、race_results に書く行の組み立て（scrape-results.js から分けた部分）。 | getRaceResultUrl, fetchRaceResultHtml, parseRaceResultHtml, scrapeRaceResult, buildRaceResultRow ほか2件 |
| `scripts/lib/raceResultParser.js` | 公式の結果ページ（boatrace.jp raceresult）の全項目パーサー（純関数。DB・取得先に接続しない） | parseRaceSeconds, parseStartCell, classifyRaceStatus, parseRaceResultPage, RESULT_PARSER_VERSION ほか2件 |
| `scripts/lib/raceResultPersist.js` | — | persistRaceResults |
| `scripts/lib/raceResultRowParts.js` | scripts/daily/scrape-results.js の行の組み立て・判定のうち、DB に触らない純粋な部分。 | resultPayoutEntries, payoutColumns, popularityColumns, courseColumns |
| `scripts/lib/raceResultRows.js` | 結果ページの全項目（scripts/lib/raceResultParser.js）から、DBへ書く行・旧形式の解析結果を作る（純関数）。 | toLegacyResult, buildResultExtras, buildTimingRows, buildPayoutRows |
| `scripts/lib/raceResultRun.js` | — | runForRaces |
| `scripts/lib/raceResultSchema.js` | 結果系の新しい列・テーブル（マイグレーション077〜079・119）が、接続先のDBに適用済みかの判定。 | detectResultSchema, clearResultSchemaCache, RESULT_SCHEMA_TARGETS, SCHEMA_CACHE_TTL_MS |
| `scripts/lib/raceSchedule.js` | レーススケジュール管理モジュール | getRaceSchedule, getRacesInWindow, getRacesAfterStart, getRacesPastResultWindow, getRacesBeforeStart |
| `scripts/lib/raceSeriesJob.js` | 節（race_series、マイグレーション084）の定期取得。共通ラッパ向けハンドラー（api/cron/race-series.js）。 | runRaceSeriesJob, RACE_SERIES_EXPECTED_VENUES |
| `scripts/lib/raceSeriesLabels.js` | 1レース分の「締切・グレード・何日目・大会名」を DB の行から取る（BOA-1309）。全貌・人気薄の1着・/today の SNS が同じ部品を使う。 | raceLabelsFromRows, fetchRaceLabels, RACE_LABEL_COLUMNS, deadlineOf |
| `scripts/lib/raceSeriesLookup.js` | 節（race_series、マイグレーション084）から「その日が節の何日目か」を導く（BOA-501）。 | deriveSeriesDay, indexSeriesByVenue, findSeriesFor, hasCancellationBefore, buildSeriesDayByVenue ほか2件 |
| `scripts/lib/raceSeriesRows.js` | 節（開催）の確定結果（mergeMonthlySchedules の series）→ race_series の行への変換（純関数） | buildSeriesRows, SERIES_TABLE, SERIES_COLUMNS |
| `scripts/lib/raceSeriesSync.js` | 節（race_series、マイグレーション084）を、月間スケジュールの解析済みページから作って書く共通の部品。 | shiftYm, planRaceSeriesRows, writeRaceSeriesRows, ymOf, firstDayOf ほか2件 |
| `scripts/lib/raceStageParser.js` | racelist ページの `.title16_titleDetail__add2020` から開催ステージ名 | scrapeRaceStage |
| `scripts/lib/raceStatusJob.js` | 中止・順延の早期確定（race_status、共通ラッパ cronWrapper.js の continuous ジョブ）。 | runRaceStatusJob, RACE_STATUS_CONCURRENCY, CONFIRM_REASON |
| `scripts/lib/raceStatusParsers.js` | 開催場一覧（race/index）と結果ページ（raceresult）から、中止・順延の告知を読み取る純粋関数。 | raceIndexUrl, raceResultUrl, classifyStatusText, parseVenueStatuses, isRaceCancelledPage |
| `scripts/lib/racelistBackfill/io.js` | 出走表の取り直し（段4）の DB の読み書き（job.js が使う）。設計: docs/design/past-data-backfill/weather-ra… | progressReads, listGapRaceIds, listConditionGapRaceIds, fillCondition, listTargets ほか7件 |
| `scripts/lib/racelistBackfill/job.js` | 出走表の取り直し（段4）のジョブ。api/cron/racelist-backfill.js が共通ラッパの run で呼ぶ。 | runRacelistBackfill, RACELIST_BACKFILL_JOB, initialCursor |
| `scripts/lib/racelistBackfill/labels.js` | 出走表の取り直し（段4）のレースの札（race_labels）と距離（race_distance_m）の純関数（DB・取得先に接続しない）。 | readRaceFields, tallyStabilizer, tallyControl, controlRaceIds, tallyRaceFields ほか11件 |
| `scripts/lib/racelistBackfill/plan.js` | 出走表（racelist）の取り直し（段4）の判断を決める純関数（DB・取得先に接続しない）。 | sameDayWindow, classifyResponse, buildFixedFillRows, differingColumns, fillDecision ほか14件 |
| `scripts/lib/racelistBackfillRows.js` | 出走表（racelist）過去分バックフィルの、行の組み立て・URL・アーカイブパス（純関数。DB・取得先に接続しない） | parseRaceId, buildRacelistUrl, racelistArchiveRelPath, buildFillRow, buildFillRowsForRace ほか2件 |
| `scripts/lib/racerBoatReturnBaselineJob.js` | 選手ページの回収率の全国の基準（racer_boat_return_baseline）を毎晩数え直す（api/cron/racer-boat-return-ba… | sumByBoat, buildBaselineRows, runRacerBoatReturnBaselineJob, BASELINE_TABLE, BASELINE_RPC ほか2件 |
| `scripts/lib/racerCareerCore.js` | — | mergeCareerResult, staleRowsOf, chunk, writeCareerRows, runKbEra ほか4件 |
| `scripts/lib/racerCareerDb.js` | 選手ページの集計の表（racerCareerJob.js）の DB の読み（判定の材料・計算の RPC・今ある行・kb の指紋）と、計算の記録の書き込み。 | loadJudgeInputs, computeCounts, fetchExistingKeys, writeMeta, kbFingerprint ほか4件 |
| `scripts/lib/racerCareerJob.js` | — | runMainEra, runRacerCareerMainJob |
| `scripts/lib/racerCareerSeries.js` | 選手ページの集計の表の判定の材料のうち、特別な節（同じ開催日に2つの格が混ざる節・公式が別の格で数えた節）の | finalStagesOf, specialSeriesGroups, splitByRacerLinks, gradeOverridesOf, halfMonthRanges ほか6件 |
| `scripts/lib/racerCareerSplit.js` | kb 層の計算（RPC compute_racer_career_counts）が打ち切りで落ちた期間を、半分に割って数え直す。 | isTimeoutError, computeSplittingOnTimeout |
| `scripts/lib/racerFlyingAdjust.js` | スタートの速さランキングの F の数に、最新の出走表より後の F を足す（P2-a、オーナー決定 2026-12-20「足す」）。 | addFlyingAfterEntry, adjustLatestFWithFlying |
| `scripts/lib/racerNews/dedup.js` | — | isAlreadyProcessed |
| `scripts/lib/racerNews/officialGradeAnnouncements.js` | — | collectGradeAnnouncementNews |
| `scripts/lib/racerNews/pendingReview.js` | — | listPending, listAll, hasItemForSourceUrl, addPendingItem, updateStatus ほか3件 |
| `scripts/lib/racerNews/templates.js` | — | generateGradeAnnouncementNews |
| `scripts/lib/racerNewsJob.js` | 選手ニュース（B5、racer_news・racer_news_pending）の共通ラッパ向けハンドラー（tasks.md T4b-15-1）。 | runRacerNewsJob |
| `scripts/lib/racerPopularityRecordJob.js` | 「人気と実際の勝ち数」の日ごとの数（racer_popularity_daily・racer_popularity_days、マイグレーション 246）を数えて… | pickDates, countDay, runRacerPopularityRecordJob, FIRST_DATE, MAX_DAYS ほか1件 |
| `scripts/lib/racerProfileSync.js` | — | parseArgs, fetchHtmlWithRetry, parseProfileHtml, getProfileUrl, toSeasonStatsRow ほか16件 |
| `scripts/lib/racerProfileSyncSteps.js` | — | createSyncCounters, createSyncState, populationLogLine, runSyncWorkers, buildSyncSummary ほか1件 |
| `scripts/lib/racerProfilesJob.js` | 選手プロフィール・期別成績（B6、racer_profiles）の共通ラッパ向けハンドラー（tasks.md T4b-16-1）。 | resolveChunkSize, runRacerProfilesJob, RACER_PROFILES_CHUNK, RACER_PROFILES_CONCURRENCY |
| `scripts/lib/racerRecentFormJob.js` | 直近30走の2連対率ランキングの元の表（racer_recent_form）を毎朝数え直す（api/cron/racer-recent-form.js）。 | buildRecentRows, runRacerRecentFormJob, RECENT_TABLE, RECENT_RPC, SINCE_DAYS |
| `scripts/lib/racerSeasonStats.js` | — | getSeasonStatsUrl, isRacerPageNotFound, derivePeriodLabel, parseSeasonStatsHtml, scrapeSeasonStats ほか2件 |
| `scripts/lib/racerSexRows.js` | 選手の性別の表 racer_sex（214）の書き手。fan（期別成績、1=男・2=女）から、選手1人に1行を書く。 | buildRacerSexRows, planRacerSexWrites, syncRacerSex, RACER_SEX_TABLE |
| `scripts/lib/racerSnapshotPlan.js` | 選手ページのスナップショット（BOA-848）を、このビルドで作るか・どの選手を作るかを決める。 | planRacerSnapshots, canSaveRacerSnapshot, decideRacerSnapshotSource, sourceChangedDuringCopy, olderIso ほか4件 |
| `scripts/lib/racerStRankingJob.js` | スタートの速さランキングの元の表（racer_st_ranking）を毎朝数え直す（api/cron/racer-st-ranking.js）。 | racerBands, buildRankingRows, checkYesterdayResults, racerIdRange, collectLatestF ほか5件 |
| `scripts/lib/racerStStats.js` | 選手のST統計（racer_aggregated_stats の avg_st / avg_st_last_30 / st_stddev / | countsAsStart, computeRacerStStats, fetchRacerEntries, fetchStartTimingsForEntries, RECENT_ST_WINDOW ほか1件 |
| `scripts/lib/raceresultBackfill/io.js` | 結果のページの気象の取り直し（段2a）の DB の読み書き（job.js が使う）。設計: docs/design/past-data-backfill/wea… | listTargets, hasWeatherTable, writeWeather, listStoredRaceIds, listStoredRow |
| `scripts/lib/raceresultBackfill/job.js` | 結果のページ（raceresult）の気象の取り直し（段2a）のジョブ。api/cron/raceresult-backfill.js が共通ラッパの run … | runRaceresultBackfill, RACERESULT_BACKFILL_JOB, initialCursor |
| `scripts/lib/raceresultBackfill/plan.js` | 結果のページ（raceresult）の気象の取り直し（段2a、本体の期の欠け）の判断を決める純関数（DB・取得先に接続しない）。 | windowOf, raceresultUrl, classifyResponse, needsWeather, buildWeatherRow ほか11件 |
| `scripts/lib/racesInit/digest.js` | 朝の初期化（races-init）の shadow で記録する、レースごとのダイジェスト（純粋関数。DB・取得先に接続しない）。 | raceIdOf, digestScrapedRace, digestScrapedVenue, digestDbRace, compareRaceDigests |
| `scripts/lib/racesInit/ghaSkip.js` | GitHub Actions 側の朝の初期化（morning-init.js）を止める変数 SKIP_MORNING_INIT_ON_GHA の判定（純粋関数）… | decideMorningInitOnGha, FALLBACK_FROM_JST_HOUR |
| `scripts/lib/racesInit/job.js` | 朝の初期化（A8、races・race_entries・predictions の初期化）の共通ラッパ向けハンドラー（tasks.md T4b-07-4、 | inCautionAlertUntil, resolveVenuesLimit, defaultCheckNoProgram, runRacesInitJob, createPredictCodeOnTick ほか3件 |
| `scripts/lib/racesInit/predictCodeCheck.js` | 予測ロジックの変更検知による再生成（WS4b T4b-07-5、plan.md §4.2(d)・設計判断(g)）。 | hashFiles, computePredictCodeHash, checkPredictCodeChange, PREDICT_CODE_HASH_JOB, PREDICT_LOGIC_FILES |
| `scripts/lib/racesInit/runReport.js` | 朝の初期化（job.js の runRacesInitJob）の1回の起動の報告（last_report）・応答の本文・失敗の文を作る。 | buildRunResult, ALERT_NOTIFY_HOURS |
| `scripts/lib/racesInit/venueSteps.js` | 朝の初期化（job.js の runRacesInitJob）の会場の処理と、会場一覧の再確認。cursor（進捗）を書き換える。 | backoffMinutes, isBreakerOpenError, processVenues, recheckVenueList, remainingVenues |
| `scripts/lib/rawHtmlArchive.js` | 取得した生HTMLの保管（optimal-scraping-design.md §2.2・承認済みQ1）の最小実装。 | rawHtmlPath, archiveRawHtml, RAW_HTML_BUCKET |
| `scripts/lib/relativeImportGraph.js` | 相対 import を辿って、入口から届くファイルを集める（node 標準だけを使う）。 | codeFiles, relativeSpecs, resolveSpec, reach, CODE ほか2件 |
| `scripts/lib/releaseCheckDispatch.js` | release-dispatch が Deploy Hook を叩いた後に、出した master の先の sha で e2e-release.yml（本番の U… | releaseCheckTimeout, dispatchReleaseCheck, releaseCheckAlerts, releasedReport, RELEASE_CHECK_WORKFLOW ほか4件 |
| `scripts/lib/releaseDecide.js` | 本番のデプロイをまとめて出すかどうかの判定（純関数、ADR-0106）。起動と GitHub の読み取りは releaseDispatch.js。 | freshnessBasis, decideRelease, COMPARE_FILES_CAP, FRESH_HEAD_MS, AUTOMATED_COMMIT_EMAIL ほか1件 |
| `scripts/lib/releaseDispatch.js` | 本番のデプロイをまとめて出す（ADR-0106、オーナー 2026-11-06 決定）。Vercel Cron（api/cron/release-dispatc… | staleReleaseAlerts, summarizeGates, fetchMasterHead, fetchCompare, fetchGateRuns ほか8件 |
| `scripts/lib/releaseFullCheck.js` | 範囲の赤を解く全件の検査（ADR-0106 の 2026-11-24 の追記）。releaseDispatch.js が、出す範囲に失敗した run がある・ | applyFullRuns, fetchFullRuns, readFullChecks, startFullChecks, fullRunTitle |
| `scripts/lib/releasePreE2e.js` | 配備の前の全件 E2E を起こす（docs/design/e2e-selected-scope/design.md 4章、段 C2）。Vercel Cron（a… | preE2eReport, createReleasePreE2eRun, PRE_E2E_WORKFLOW, PRE_E2E_TIMEOUT_MS |
| `scripts/lib/renderJsx.js` | verify から React の部品（.jsx）を jsdom に描き、DOM を返す（hq のオーナー決定 2026-11-09）。 | resolve, load, renderJsx |
| `scripts/lib/renderWithFreshPage.js` | 新しいページを開く関数を作る。ブラウザが落ちていたら起動し直してから開く。 | createPageOpener, renderWithFreshPage |
| `scripts/lib/repoPaths.js` | repoPaths.js - リポジトリのパスの一覧と、ある ref の版のファイルを git から読む（HR74）。読むだけで、書かない・ネットワークに触れな… | listRepoPaths, showAtRef |
| `scripts/lib/reportComparison.js` | 定点観測レポート（search-console-report.js / i18n-demand-report.js）の | findPreviousReport, findRecentReports, detectTrend, perDay, formatDelta |
| `scripts/lib/riskRuleMatcher.js` | SNSリスクルールの部分一致判定（Node・Edge共通の純粋関数）。 | matchRiskRules, draftRiskFields, bundleRiskFields |
| `scripts/lib/riskRules.js` | SNSマーケティングハブ Phase 2用 risk-rules.json 決定的照合ユーティリティ | checkRiskRules |
| `scripts/lib/roQuery.js` | 本番の読み取り専用ロール claude_ro で1文を実行する（scripts/db/ro-query.js の本体、ADR-0096）。 | checkReadStatement, parseRowLimit, checkRoUrl, isRetryableConnectError, connectWithRetry ほか7件 |
| `scripts/lib/rookieDaily.js` | 朝のジョブの新人の部分（rookie_daily・rookie_milestones の前日の分）を組み立てる純関数（docs/design/outer-boa… | runsByRacer, planMilestones, rookieDailyRows, MILESTONE_WINDOW_DAYS, isRookieOn |
| `scripts/lib/rookieMilestones.js` | 新人の節目（初勝利・初優出・初の3着内）を race_facts の行から数える（docs/design/outer-boats-alert/plan.md §… | kindsOf, scanMilestones, MILESTONE_KINDS, ROOKIE_MIN, ROOKIE_DAYS |
| `scripts/lib/schemaDetect.js` | 「マイグレーションの列・テーブルが、接続先のDBに適用済みか」の判定（共通処理） | createSchemaDetector, DEFAULT_SCHEMA_CACHE_TTL_MS |
| `scripts/lib/schemaErDiagram.js` | schemaErDiagram.js — 本番スキーマの写し（docs/reference/schema-snapshot.json、ADR-0102）から、 | domainOf, mermaidType, relationshipOf, buildSchemaEr, renderDomainDiagram ほか3件 |
| `scripts/lib/schemaSnapshot.js` | 本番スキーマの写し（docs/reference/schema-snapshot.json、ADR-0102）を組み立てる純粋関数。DB に触れない。 | ledgerFiles, appliedLedgerState, snapshotFreshness, buildSnapshot, serializeSnapshot ほか4件 |
| `scripts/lib/schemaSnapshotParts.js` | scripts/lib/schemaSnapshot.js から移した、スキーマの写しの組み立ての部品（記号の表・並べ替えの道具・表／列／制約／索引／ポリシー／ | buildRelations, addColumns, addConstraints, addIndexes, addPolicies ほか8件 |
| `scripts/lib/scramVerifier.js` | PostgreSQL の SCRAM-SHA-256 の検証子（pg_authid.rolpassword の形）を作る。RFC 5802 / RFC 7677… | scramSha256Verifier, SCRAM_ITERATIONS |
| `scripts/lib/scrapeJobs/circuitBreaker.js` | ホスト単位のサーキットブレーカー（BOA-368、plan.md §2.2・§8、ADR-0067）。 | createCircuitBreaker, BreakerOpenError, FetchStoppedError |
| `scripts/lib/scrapeJobs/circuitBreakerParts.js` | — | normalizeBreakerRead, effectiveBlockLevel, blockDurationMs, MAX_BREAKER_LEVEL, blockBaseOf ほか9件 |
| `scripts/lib/scrapeJobs/cleanup.js` | 予定表の保守（scrape-cleanup、plan.md §3.9・T4a-11）。日次（JST 04:00）。 | cleanupCutoffs, runCleanup, SLOT_RETENTION_DAYS |
| `scripts/lib/scrapeJobs/concurrency.js` | 並列度の上限つきの map（取得先への負荷を抑える。plan.md §8）。 | mapWithConcurrency, createSemaphore |
| `scripts/lib/scrapeJobs/cronWrapper.js` | Vercel Cron 向けの共通ラッパ（plan.md §2.2）。各データセットの api/cron/*.js は、これを経由する。 | isAuthorized, shouldEnsureSlots, createCronFetchContext, runScrapeJob, createScrapeCronHandler ほか2件 |
| `scripts/lib/scrapeJobs/cronWrapperParts.js` | — | defaultWorker, createShouldStop, createRecordFailure, tickFailureInfo, summaryVerdict ほか19件 |
| `scripts/lib/scrapeJobs/dailyJob.js` | 日次ジョブの共通部分（plan.md §4.3）。 | resolveTargetDate |
| `scripts/lib/scrapeJobs/expectedUnpublished.js` | 発売開始の遅れ（想定内の未公開。BOA-386・完了の定義Bの見直し）: 「発走60分前のオッズが、その窓（±3分）の間は | laterOffsetsOf, firstRaceIdSet, slotDeadlineOf, isPastWindow, isExtensionSuccess ほか8件 |
| `scripts/lib/scrapeJobs/fetchCounter.js` | 取得先への取得の数を数え、fetch_counts（マイグレーション185）へ足す（BOA-1145 P3 = spec §7.1 の M2、ADR-0101 … | fetchKindOf, fetchTargetOf, jstDayHour, createFetchCounter, FETCH_COUNT_RPC |
| `scripts/lib/scrapeJobs/fetchCounts.js` | M1: 最終 outcome と累積 attempts からの固定ページ数による近似。純粋関数。 | validateTargetDate, dailyFetchCounts, FETCH_COUNT_NOTES |
| `scripts/lib/scrapeJobs/finalOddsHandlers.js` | 締切時オッズ（公式）の取り直し（BOA-496）の Vercel Cron ハンドラー。api/cron/odds-final.js から使う。 | parseFinalOddsRaceId, savedPagesOf, parseFinalOddsPage, computeFinalOddsDigest, createFinalOddsSlotHandler ほか3件 |
| `scripts/lib/scrapeJobs/ghaSkipGateParts.js` | — | openBreakerKey, resultMakers, dailyTargetInstant, buildRestJobStateClient, jobKeysFor ほか16件 |
| `scripts/lib/scrapeJobs/htmlFetch.js` | politeFetch（Response を返す）を、既存のスクレイパー（scrape-to-json.js・scrape-pcexpect.js）が受け取る | makeFetchHtml |
| `scripts/lib/scrapeJobs/monitor.js` | データ取得の監視（完了の定義C、plan.md §7）。予定表（scrape_slots）とジョブ状態（scrape_job_state）から、 | postSlack, runMonitor |
| `scripts/lib/scrapeJobs/monitorAlerts.js` | — | evaluateExpired, evaluateRacesPresent, evaluateWindowRates, evaluateDetectionLag, evaluateJobStates ほか2件 |
| `scripts/lib/scrapeJobs/monitorFormat.js` | — | formatAlertMessage, formatDailySummary |
| `scripts/lib/scrapeJobs/monitorInput.js` | — | collectMonitorInput |
| `scripts/lib/scrapeJobs/monitorWindowStats.js` | — | livenessCheckable, percentile, computeWindowStats, aggregateByJob, THRESHOLDS ほか3件 |
| `scripts/lib/scrapeJobs/nearOddsHandlers.js` | 締切2分前と1分前の3連単オッズを取る、Cron の job 'odds_near' のハンドラー（オーナー 2027-01-01）。 | createNearOddsSlotHandler, NEAR_ODDS_TABLE |
| `scripts/lib/scrapeJobs/oddsDigest.js` | オッズ取得（A3）の shadow で記録する result_digest（scrape_slots.result_digest）の計算。 | computeOddsDigest, ODDS_DIGEST_FULL_KEYS |
| `scripts/lib/scrapeJobs/oddsHandlers.js` | オッズ取得（A3）の Vercel Cron ハンドラー（共通ラッパ cronWrapper.js に渡す関数の組み立て）。 | parseOddsRaceId, shouldProbeWinFirst, createOddsSlotHandler |
| `scripts/lib/scrapeJobs/outcomes.js` | スロット・ジョブの結果（outcome）の扱い（純粋関数）。 | isFinalOutcome, truncateError, applyZeroRowGuard, computeRetryAt, FINAL_OUTCOMES ほか2件 |
| `scripts/lib/scrapeJobs/pcexpectHandlers.js` | 公式コンピュータ予想（B1、external_predictions）の Vercel Cron ハンドラー（共通ラッパ cronWrapper.js に渡す関… | parsePcexpectRaceId, createPcexpectSlotHandler |
| `scripts/lib/scrapeJobs/politeFetch.js` | 取得先（boatrace.jp 等）への、負荷に配慮した取得（ADR-0067・BOA-368、plan.md §2.2・§8）。 | hostKeyOf, pathKeyOf, createPoliteFetch, DEFAULT_USER_AGENT, DEFAULT_BLOCK_PATH_KEYS ほか1件 |
| `scripts/lib/scrapeJobs/politeFetchParts.js` | — | describeBlockedResponse, parseRetryAfterMs, BLOCKED_STATUSES, FetchError, backoffMs ほか3件 |
| `scripts/lib/scrapeJobs/preRaceDigest.js` | レース情報（A1）・展示（A2）の shadow で記録する result_digest（scrape_slots.result_digest）の計算。 | computeRaceInfoDigest, computeExhibitionDigest, RACE_ENTRY_DIGEST_COLUMNS, RACE_CONDITION_DIGEST_COLUMNS, EXHIBITION_DIGEST_COLUMNS |
| `scripts/lib/scrapeJobs/preRaceHandlers.js` | レース情報（A1）・展示（A2）の Vercel Cron ハンドラー（共通ラッパ cronWrapper.js に渡す関数の組み立て）。 | parsePreRaceId, createScheduleLoader, createSeriesDayLoader, createRaceInfoSlotHandler, createExhibitionSlotHandler ほか5件 |
| `scripts/lib/scrapeJobs/predictionOddsHandlers.js` | 買い目オッズ（A4、prediction_odds）を、A3（オッズ取得、race_odds）の成功フックから導出する（BOA-404、 | fetchPredictionsByModel, fetchLatestRaceOdds, deriveRowsForRaces, buildShadowDigest, deriveAndUpsertPredictionOdds ほか3件 |
| `scripts/lib/scrapeJobs/registry.js` | ジョブレジストリ: 窓・許容幅・再試行・リース・並列度・実行時間の定義（plan.md §3.6・§4.3・§4.4）。 | nextPollTime, graceOverridesOf, windowJobNames, slotDefsFor, validateRegistry ほか3件 |
| `scripts/lib/scrapeJobs/registryParts.js` | registry.js から移した、レジストリの定義を読む小さな純関数（registryValidate.js と registry.js が共有する。循環を避… | isCatchupOffset, isWeightOnlyOffset, mainWindowOffsetsOf, graceMinFor, activeMinutesOf ほか8件 |
| `scripts/lib/scrapeJobs/registryValidate.js` | registry.js の validateRegistry から移した、ジョブ定義ごとの検査（problems へ追記する。順・文は元のまま）。 | validateJobDef |
| `scripts/lib/scrapeJobs/resultDigest.js` | 結果取得（A6）の shadow で記録する result_digest（scrape_slots.result_digest）の計算。 | pickResultColumns, pickStartTimingColumns, computeResultDigest, RESULT_DIGEST_COLUMNS, START_TIMING_DIGEST_COLUMNS |
| `scripts/lib/scrapeJobs/resultHandlerParts.js` | resultHandlers.js の catch-up（createResultCatchupRun）と Kファイル同期（createKFileSyncRun… | catchupCandidates, summarizeCatchupResults, expiredResultSlots, racesWithoutConfirmedCancellation, openResultSlots ほか9件 |
| `scripts/lib/scrapeJobs/resultHandlers.js` | 結果取得（A6）まわりの Vercel Cron ハンドラー（共通ラッパ cronWrapper.js に渡す関数の組み立て）。 | parseRaceId, addDays, overdueWindows, createResultSlotHandler, createResultOnTick ほか5件 |
| `scripts/lib/scrapeJobs/schemaErrors.js` | 「予定表のテーブル・関数がDBに無い」エラーの判定。 | isScrapeSchemaMissingError, isClaimByOffsetMissingError, SCRAPE_SCHEMA_OBJECTS |
| `scripts/lib/scrapeJobs/statusSummary.js` | scrape-monitor の結果を、鍵なし・集計だけで読める形にする（BOA-1480、ZB15 票4）。 | summarizeStatus, readStatusSummary, MONITOR_JOB |
| `scripts/lib/scrapeJobs/store.js` | 予定表（scrape_slots）・ジョブ状態（scrape_job_state）へのアクセス（Supabase実装）。 | createSupabaseStore |
| `scripts/lib/scrapeJobs/storeBreaker.js` | store.js（createSupabaseStore）から移したサーキットブレーカーの保存（createBreakerMethods。振る舞いは元のまま）。 | createBreakerMethods, BREAKER_RPC_RECHECK_MS, FETCH_STOP_RECHECK_MS |
| `scripts/lib/scrapeJobs/storeParts.js` | store.js（createSupabaseStore）から移したメソッドの群の工場（振る舞いは元のまま）。 | createStateMethods, createSlotMethods, TICK_WRITE_INTERVAL_MS, wrap |
| `scripts/lib/scrapeJobs/testing/fakeSupabaseClient.js` | テスト用のインメモリの Supabase クライアント（PostgREST の、検証に必要な部分だけ）。DB・取得先に接続しない。 | createFakeSupabaseClient |
| `scripts/lib/scrapeJobs/testing/memoryStore.js` | テスト用のインメモリのストア（store.js と同じインターフェース）。共通ラッパの検証（verify-scrape-jobs.js）専用。 | createMemoryStore |
| `scripts/lib/scrapeJobs/time.js` | 予定表（scrape_slots）まわりの時刻計算（純粋関数。実行環境のタイムゾーンに依存しない） | toJstDateString, jstStartOfDay, jstMinutesOfDay, raceStartInstant, slotDeadline ほか2件 |
| `scripts/lib/scrapeJobs/venueDailyJob.js` | 会場公式サイトから、会場ごとに取得する日次ジョブの共通の流れ（B3 会場別モーター成績・B4 進入コース別選手成績。 | runVenueDailyJob |
| `scripts/lib/scrapeJobs/venueJobSupport.js` | 会場ごとに取得する日次ジョブ（B3 会場別モーター成績・B4 進入コース別選手成績。tasks.md T4b-14・T4b-13）の | updateHealthForDate, isTransientReason, reasonFromError, previouslySettledVenues, driftAlertsToReport |
| `scripts/lib/scrapeToJson.js` | — | defaultFetchHtml, getTodayVenues, scrapeVenue |
| `scripts/lib/seoKeywordKpi.js` | SEOワード戦略のKPI集計（集客レーン、2026-09-29） | classifyQuery, summarizeClusters, weekStartOf, weeklySeries, trackedQueryWeekly ほか3件 |
| `scripts/lib/sitemapBlogPages.js` | — | getBlogPosts, BLOG_DIR |
| `scripts/lib/sitemapLanguagePages.js` | — | LOCALIZED_PAGES, LANGUAGE_ONLY_PAGES, localizedPages |
| `scripts/lib/sitemapLastmod.js` | sitemap.xml の lastmod を「実際に中身が変わった日」にするための部品（BOA-599）。 | gitLastCommitDate, laterDate, renderUrlEntry |
| `scripts/lib/sitemapRacerPages.js` | — | freshNewsRacerIdsOf, racerSitemapEntry |
| `scripts/lib/sitemapStaticPages.js` | — | staticPages |
| `scripts/lib/slitCourseBoardRefresh.js` | スリット×コースの表の12通りの答え（slit_course_board_cache、マイグレーション 244）を作り直す。 | computeBoard, refreshSlitCourseBoard, runSlitCourseNightly, SC_CACHE_TABLE, BOARD_CLASSES ほか2件 |
| `scripts/lib/slitCourseDailyJob.js` | スリット隊形×コースの1日ごとの件数（slit_course_daily・slit_course_days、マイグレーション 226）を数えて書く。 | countDayResults, processSlitCourseDay, runSlitCourseDailyJob, SC_DAILY_TABLE, SC_DAYS_TABLE ほか5件 |
| `scripts/lib/snapshotStatus.js` | AI クローラー向けスナップショット生成（generate-ai-snapshots.js）の結果を、見える形にまとめる。 | summarizeSnapshotRun, addSnapshotGroup, failedSnapshotGroups, racerSnapshotProblems, RACER_SNAPSHOT_STALE_HOURS |
| `scripts/lib/sns/bundlePublicationBlocked.js` | — | isBundlePublicationBlocked |
| `scripts/lib/sns/deadlineIso.js` | — | deadlineIso |
| `scripts/lib/sns/finalsImageBase.js` | — | hasPoll, pngSize, checkImages, schedule, dailyLimitReason ほか20件 |
| `scripts/lib/sns/fullPictureRows.js` | 全貌動画の取り込み（scripts/sns/push-full-picture.js）から移した、下書きの文と行の組み立て（純粋関数）。 | fullYoutubeText, draftRows, fullTagsOf, draftTexts |
| `scripts/lib/sns/fullPictureShape.js` | — | supersedePlan, schedule, bakedDeadlineReasons, FULL_PICTURE_FORMAT, FILES ほか20件 |
| `scripts/lib/sns/mp4Info.js` | MP4 の大きさと尺の純粋な読み取り。push-setsu-kiryoku-short.js から移した（字は同じ） | mp4Info |
| `scripts/lib/sns/publicDisplayCheck.js` | — | checkPublicDisplay |
| `scripts/lib/sns/researchPushRules.js` | — | PUSH_RULES |
| `scripts/lib/sns/researchSchedule.js` | — | schedule, dryRunClock, checkTiming, DEADLINE_AFTER_MIN, EXPIRES_BEFORE_MIN ほか12件 |
| `scripts/lib/sns/sendHolds.js` | — | sendHolds, mobileHolds |
| `scripts/lib/sns/setsuDeadlines.js` | 節の機力の Shorts の締切の照合（純粋関数）。push-setsu-kiryoku-short.js から移した（字は同じ） | finalDeadlineMismatch, borderDeadlineMismatch, eveDeadlineMismatch, raceNumberOf, isFinalStage |
| `scripts/lib/sns/shortSchedule.js` | — | schedule, checkTiming, youtubeRoomReason, dryRunClock, SEND_DELAY_SEC ほか10件 |
| `scripts/lib/sns/siteBaseUrl.js` | — | SITE_BASE_URL |
| `scripts/lib/sns/thinkingGradeDay.js` | — | thinkingGradeDayVenue, todayTargetReason, THINKING_GRADE_DAY_GRADES, THINKING_GRADE_DAY_MIN_RACE_NUMBER, THINKING_GRADE_DAY_MAX_RACE_NUMBER ほか1件 |
| `scripts/lib/sns/todayDigestStatus.js` | /today の X 投稿の版（digestRevision）と、載せる候補のレースの状態（pickRaceStatus）。 | digestRevision, pickRaceStatus, TODAY_SCREEN_KEY |
| `scripts/lib/sns/todayDraft.js` | — | isTodayDraft |
| `scripts/lib/sns/todayModel.js` | /today のモデル（人の画面の部分集合）の組み立て。api/_lib/botToday.js から字のまま下ろした物（scripts/lib から api/… | buildTodayModel, NOT_GENERATED_TEXT, CARD_PREVIEW_COUNT |
| `scripts/lib/sns/xApiBase.js` | — | X_API_BASE |
| `scripts/lib/sns/xLength.js` | X の投稿の文字数（2026-10-14 オーナー決定: X は長文の1投稿、Premium 前提）。 | xPostValid, X_POST_MAX, X_LONG_POST_MAX, xPostMax |
| `scripts/lib/sns/xSend.js` | — | mobileVersion, createXSnapshot, runXSendJob, createMockXAdapter |
| `scripts/lib/sns/xSendCore.js` | X の送信の定数・投票の検査・sha256・保留の理由（外部通信も store も使わない純粋な部分）。 | waitSecsOf, pollOptionsIssue, pollDurationMinutes, sha256, holdReasonOf ほか10件 |
| `scripts/lib/sns/youtubeQueue.js` | — | fillFullUrl, runYoutubeQueueJob, runYoutubePublishJob, resumeRetainedYoutubeJob, createMockYoutubeAdapter ほか4件 |
| `scripts/lib/snsAutoPlanRunner.js` | SNS の自動送信の計画（sns-pdca-loop tasks 12 の前半、cron `sns_auto_plan`、plan §2、ADR 0094）。 | runSnsAutoPlan, planCandidates, evaluateChannel |
| `scripts/lib/snsAutoPlanRunnerEvaluate.js` | SNS の自動送信の計画の検査（api/ の checkPublicDisplay・sendHolds は runner から引数で渡す）。snsAutoPla… | sharedChecks, evaluateChannel |
| `scripts/lib/snsAutoPlanRunnerParts.js` | SNS の自動送信の計画の部品。snsAutoPlanRunner.js から、定数・素材の振り分け（planCandidates）・ | planCandidatesWith, reviewGate, AUTO_PLAN_STAGES, NOTIFY_BEFORE_MIN, VETO_BEFORE_MIN ほか7件 |
| `scripts/lib/snsAutoPlanRunnerStore.js` | SNS の自動送信の計画の DB 操作（PostgREST の読み書き）。snsAutoPlanRunner.js の createAutoPlanStore … | createAutoPlanStore |
| `scripts/lib/snsDailyRunner.js` | SNS の暦日の値の取り込み（sns-pdca-loop tasks 22、cron `sns_daily`、plan §5）。JST 10:00 に1日1回、… | runSnsDaily, mergeSameKey |
| `scripts/lib/snsDailyRunnerGa4.js` | SNS の暦日の取り込みの GA4 側。snsDailyRunner.js から、collectGa4（割った）・collectSetsuShort・setsu… | collectGa4, setsuShortLink, collectSetsuShort |
| `scripts/lib/snsDailyRunnerParts.js` | SNS の暦日の取り込みの共通の部品。snsDailyRunner.js から、定数・指標の定義の文（def）・日付の関数を移した（振る舞いは同じ）。 | ptMidnightUtc, SNS_DAILY_LOOKBACK_DAYS, UTM_CAMPAIGNS, SETSU_SHORT_FORMAT, CHANNEL_METRICS ほか16件 |
| `scripts/lib/snsDailyRunnerStore.js` | SNS の暦日の取り込みの DB 操作（PostgREST）。snsDailyRunner.js の createSnsDailyStore を移した（振る舞い… | createSnsDailyStore |
| `scripts/lib/snsDailyRunnerVideos.js` | SNS の暦日の取り込みの「チャンネルの全動画の公開から48時間・7日の値」（手で予約したショートを含む。sns_x_send_jobs に依らない）。 | listRecentUploads, dueVideoWindows, collectVideoWindows, VIDEO_WINDOWS, VIDEO_WINDOW_METRICS ほか2件 |
| `scripts/lib/snsDailyRunnerYoutube.js` | SNS の暦日の取り込みの YouTube 側。snsDailyRunner.js から、collectYoutube・collectEngaged・ytRow… | collectYoutube, collectEngaged, createYoutubeAnalyticsClient |
| `scripts/lib/snsGa4.js` | SNS の流入の GA4 の共通部分（sns-pdca-loop plan §5）。分析スクリプト（scripts/analysis/sns-pdca-base… | getServiceAccountToken, createGa4Client, X_SOURCES, YOUTUBE_SOURCES, SITE_HOST ほか6件 |
| `scripts/lib/snsMetricsRunner.js` | SNS の 48h・7d の取り込み（sns-pdca-loop tasks 21、cron `sns_metrics`、plan §5）。 | runSnsMetrics, createXMetricsReader, SNS_METRICS_MAX_JOBS, SNS_METRICS_ALERT_ATTEMPTS, SNS_METRICS_MONITOR_DAYS ほか2件 |
| `scripts/lib/snsMetricsRunnerParts.js` | SNS の 48h・7d の取り込みの部品。snsMetricsRunner.js から、指標の定義・欠測／値の行の組み立て・job の不備の判定を移した（振る… | brokenReason, missingRows, valueRows, YOUTUBE_BATCH, YOUTUBE_METRICS ほか4件 |
| `scripts/lib/snsMetricsRunnerReaders.js` | SNS の 48h・7d の取り込みの読み取り（YouTube・X）。snsMetricsRunner.js から、getJson・各 reader・daily… | createYoutubeMetricsReader, createXMetricsReader, dailySendMicrousd, YOUTUBE_API_BASE |
| `scripts/lib/snsMetricsRunnerStore.js` | SNS の 48h・7d の取り込みの DB 操作（PostgREST）。snsMetricsRunner.js から、createSnsMetricsStor… | joinDueJobs, createSnsMetricsStore |
| `scripts/lib/snsMorningHistory.js` | 朝の投稿の型の履歴（今日より前の7日、docs/design/morning-post-rebuild）。chooseMorningType（pure/morn… | morningHistoryOf |
| `scripts/lib/snsMorningMaterial.js` | 毎朝の /today の X 投稿の材料を読む（docs/design/morning-post-rebuild/plan.md §2）。返すのは script… | loadMorningMaterial |
| `scripts/lib/snsMorningPostCheck.js` | 毎朝の /today の X 投稿の本文の検査（docs/design/morning-post-rebuild/plan.md §5）。本文は scripts… | checkMorningPost |
| `scripts/lib/snsObservationCollector.js` | — | collectDueObservations, mockObservationProvider |
| `scripts/lib/snsPostTracking.js` | X の親の投稿の UTM（sns-pdca-loop tasks 23、plan §2・§5、spec C3）。 | insertTrackingUrl, prepareRaceTracking, createPostTrackingStore |
| `scripts/lib/snsScreenMarkers.js` | 送る前のリンク先の表示の確認（sns-pdca-loop tasks 10、spec A2、ADR 0091）で見る、画面ごとの印。 | SCREEN_MARKERS, SCREEN_TABS |
| `scripts/lib/snsSendRunner.js` | SNS の送信の runner（sns-pdca-loop tasks 19、cron `sns_send`）。2分ごとに、送る時刻を過ぎた job を最大 m… | runSnsSend, createPostgrestReader, createPostgrestEventWriter, createSnsSendStore, pickDueJobs |
| `scripts/lib/snsSendRunnerParts.js` | snsSendRunner.js（SNS の送信の runner）から移した、定数・小さな関数・runSnsSend の中の塊（実行の各段）。 | headlessNeed, youtubeQuotaDayWait, sendFailureOf, keptRetry, createRunState ほか26件 |
| `scripts/lib/snsSendRunnerSend.js` | snsSendRunnerParts.js から分けた、候補を順に送る段（sendCandidates）と、非公開で残した YouTube の見直しの段（res… | sendCandidates, resumeRetainedJobs |
| `scripts/lib/snsStrategyInsights.js` | SNSマーケティングハブ Phase 2用 sns_strategy_insights 共通操作関数 | getActiveInsights, getProposedInsights, createInsight |
| `scripts/lib/snsTodayCourseWinPost.js` | /today の X 投稿の型 b（v2「今日走る選手のコース別1着率」）の本文と、その機械の検査（純関数）。 | buildCourseWinPost, checkCourseWinPost, COURSE_WIN_FOOT, COURSE_WIN_LINK_LEAD, xWeightedLength |
| `scripts/lib/snsTodayDigestV3.js` | /today の X 投稿の型 v3「今日はこれだけ」（BOA-1314、オーナー 2026-11-04 承認、hq の台帳 TD02）。文だけで画像は無い。7… | loadTodayV3Material, buildTodayDigestV3, checkTodayDigestV3 |
| `scripts/lib/snsTodayDigestV3Base.js` | snsTodayDigestV3.js から移した、型 v3 の定数・文言・小さな道具（純粋）。値・文字は元のまま。 | v3DateLine, V3_BODY, V3_FINAL, V3_SEMI, V3_MIN_RUNS ほか20件 |
| `scripts/lib/snsTodayDigestV3Build.js` | snsTodayDigestV3.js の buildTodayDigestV3 から移した、本文を組む段（純粋）。順・文字・鍵の順は元のまま。 | venueDayLabels, raceHelpers, liveRaces, headerLines, finalsInfo ほか4件 |
| `scripts/lib/snsTodayNotice.js` | — | xIntentUrl, buildNoticeMessages, sendInOrder, INTENT_URL_MAX, composeBody |
| `scripts/lib/snsTodayPlanner.js` | /today（本日のデータ一覧）の画像つき X 投稿の計画（sns-pdca-loop tasks 19b、通り道 A、plan §8）。 | runTodayPlan, todayTimesOf, TODAY_URL, todayTrackingUrl, prepareTodayV3 ほか4件 |
| `scripts/lib/snsTodayPlannerAuto.js` | snsTodayPlannerDraft.js から移した、/today の自動の承認（item を notified にして承認者で承認、失敗なら戻す）。 | autoApprove |
| `scripts/lib/snsTodayPlannerCourseWin.js` | snsTodayPlannerParts.js から移した、型 b（course_win）の用意（撮影用ページの URL・中身の用意・出せるかの確認）。 | courseWinSheetUrlOf, prepareCourseWinOf, courseWinFeasibleOf, COURSE_WIN_SHEET_PATH, COURSE_WIN_SHEET_ELEMENT ほか2件 |
| `scripts/lib/snsTodayPlannerDraft.js` | snsTodayPlanner.js の runTodayPlan から移した、書く側（下書き・tracking・返信・item・自動の承認・Slack の知ら… | writeTodayDraft |
| `scripts/lib/snsTodayPlannerMorning.js` | 毎朝の /today の X 投稿（docs/design/morning-post-rebuild、cursor.today_body="morning" の… | morningTypeOf, prepareMorning, captureMorning, MORNING_BODY, morningNamesOf ほか3件 |
| `scripts/lib/snsTodayPlannerMorningRun.js` | 朝の投稿の日（scrape_job_state.cursor.today_body="morning"、docs/design/morning-post-reb… | planMorning, MORNING_LAST_TRY_MS |
| `scripts/lib/snsTodayPlannerParts.js` | snsTodayPlanner.js から移した、/today 投稿の計画の部品（時刻・型 v3/b の用意・本文 buildTodayPost・日付の道具）。 | todaySchedule, prepareTodayV3Of, typeAOf, todayCandidates, todayFeatured ほか26件 |
| `scripts/lib/snsTodayPlannerShots.js` | snsTodayPlanner.js の runTodayPlan から移した、画像まわり（/today の表示確認・型 b の撮影・型 a の龍神ソナーの図）… | assertTodayPageReady, shootCourseWinSheet, MAX_IMAGE_BYTES, launchInfoOf |
| `scripts/lib/snsTodayPlannerSource.js` | snsTodayPlannerDraft.js から移した、下書きの source_data の組み立て（純粋。型 v3・型 b の記録、deadline_qu… | sourceDataOf |
| `scripts/lib/snsTodayPlannerSteps.js` | snsTodayPlanner.js の runTodayPlan から移した、決める側の段（時間の門・前の下書きの扱い・型の選び・本文の用意・画像）。 | windowOutcome, stoppedOutcome, existingOutcome, pickedType, prepareBody ほか4件 |
| `scripts/lib/snsTodayPlannerStore.js` | snsTodayPlanner.js から移した、/today 計画の DB の道具（PostgREST の store）と朝の記録（nextTodayLog・… | createTodayStore, nextTodayLog, missedTodayText, finishTodayLog, REBUILD_MAX_FAILURES |
| `scripts/lib/snsTodayVariants.js` | /today の X 投稿の見出し（本文の1行目）を2案で日替わりに出す（2026-10-20 オーナー承認、hq 経由）。 | normalizeTodayCurrent, normalizeTodayPost, normalizeTodayVariants, normalizeTodayExperiment, pickExperimentSide ほか10件 |
| `scripts/lib/snsXSlots.js` | X の日の枠の出し物ごとの取り置き（マイグレーション 182、docs/design/x-daily-slots/plan.md）を、取り込み（push-ful… | slotDecision, checkXSlot, SLOT_KINDS, isMissingFunction, slotRoomBody ほか1件 |
| `scripts/lib/sourceFileWalk.js` | — | walkSourceFiles, readSourceFile |
| `scripts/lib/ssrCheck.js` | ページのパスを渡すと、SSR にできない所をまとめて返す（入口は scripts/maintenance/ssr-check.js）。 | bakedIn, checkPages, DEVICES |
| `scripts/lib/ssrCheckJsx.js` | SSR の検査の2回目の描画だけで使う JSX の差し替え。部品の例外をその部品で受けて記録し、隣の部品を描き続ける | Fragment, jsxDEV, jsx, jsxs |
| `scripts/lib/ssrCheckRaw.js` | 今の生の HTML（page-html・bot-page）にあって、SSR の HTML に無い物を出す（入口は scripts/maintenance/ssr… | createRecordedData, missingFrom |
| `scripts/lib/statisticalTests.js` | 統計検証ユーティリティ（正規近似ベース、外部ライブラリ非依存） | normalCDF, pearsonCorrelation, pearsonPValue, proportionZTest |
| `scripts/lib/stripNonCode.js` | コメント・文字列・テンプレート・正規表現リテラルの中身を空白に置き換える簡易な字句解析（純関数）。 | stripNonCode |
| `scripts/lib/supabaseClient.js` | — | fetchAll, supabase, isSupabaseEnabled, VENUE_CODES |
| `scripts/lib/techniqueFacts.js` | 決まり手の前集計（winning_technique_stats・losing_technique_stats）の元の読み。race_facts（ADR-011… | techniqueResultsFromFacts, fetchTechniqueResultsFromFacts |
| `scripts/lib/tideTableJob.js` | 気象庁の潮位表（推算）の取り込み（tide_station_daily、docs/design/data-gaps/db-draft.md §2・§5）。共通ラ… | planTideFetches, rowsOfTideFile, missingNextYear, progressRowOf, importStationYear ほか8件 |
| `scripts/lib/topStartFacts.js` | トップスタートの前集計（top_start_stats、R-24・T-25）の元の読み。run_facts・race_facts（ADR-0113）から、古い読… | fetchTopStartInputsFromFacts |
| `scripts/lib/turnPrediction.js` | 1マーク展開予測ロジック v5（バックエンド用） | predictFirstMarkV2, predictFirstMark |
| `scripts/lib/turnPredictionBoats.js` | 1マーク展開予測（turnPrediction.js）の艇ごとの特徴。 | clamp, predictStartTimes, stAdvantageMatrix, motorZScores, playerSkillZScores ほか2件 |
| `scripts/lib/turnPredictionPatterns.js` | 1マーク展開予測（turnPrediction.js）の決着パターン。 | rawPatterns, rankPatterns, techniqueDistribution |
| `scripts/lib/unchangedRows.js` | 「変更の無い行は書かない」ための共通ライブラリ（WS8(b)、BOA-349） | normalizeTimestamp, roundToScale, normalizeValue, diffRows, planWriteAll ほか4件 |
| `scripts/lib/unchangedRowsUpsert.js` | 「変更のある行を書くときに updated_at を設定する」テーブル（WS2、マイグレーション071）の | fetchExistingRows, formatSkipSummary, UPDATED_AT_COLUMN, UPDATED_AT_GROUP |
| `scripts/lib/unifiedModel.js` | 新AI予想モデル「unified」のスコアリング本体（AI予想モデル大規模改修 Task6b/Task8, ADR0009, FR1/FR2/FR6） | calculateUnifiedScores, softmaxProbabilities |
| `scripts/lib/unifiedPredictionRow.js` | — | calculatePlaceRecommendation, buildUnifiedPredictionRow |
| `scripts/lib/unifiedPredictionsRun.js` | — | findRacesMissingUnified, generateUnifiedPredictions |
| `scripts/lib/venueEntryCourseStats/driftHealth.js` | 進入コース別選手成績ページ（BOA-293、FR-6 Phase 6c）の、会場公式サイトのHTML構造変化の検知。 | isEntryCourseStructuralDriftReason, findEntryCourseStatsDriftAlerts, ENTRY_COURSE_STRUCTURAL_DRIFT_REASONS |
| `scripts/lib/venueEntryCourseStats/parser.js` | parser - 進入コース別選手成績（`/modules/raceinfo/?page=index_racecourse`）の | parseEntryCourseHtml |
| `scripts/lib/venueEntryCourseStats/scrape.js` | — | createHtmlFetcher, scrapeVenue, writeEntryCourseRows |
| `scripts/lib/venueEntryCourseStats/venueConfig.js` | venueConfig - 進入コース別選手成績スクレイピング対象会場設定（BOA-293） | buildEntryCourseUrl, VENUE_ENTRY_COURSE_STATS_CONFIG, EXCLUDED_VENUES |
| `scripts/lib/venueEntryCourseStatsJob.js` | 進入コース別選手成績（B4、venue_entry_course_stats）の共通ラッパ向けハンドラー（tasks.md T4b-13-1）。 | runVenueEntryCourseStatsJob, ENTRY_COURSE_CONCURRENCY |
| `scripts/lib/venueFirstWinRate.js` | 会場別の1号艇勝率（直近N日）の集計（BOA-303）。 | aggregateFirstWinRate, firstWinRacesFromFacts |
| `scripts/lib/venueGradeOf.js` | venueGradeOf.js - 会場×グレードの集計（scripts/daily/calculate-venue-grade-stats.js）で1レースを… | venueGradeOf, OFFICIAL_GRADE_SINCE_VERSION |
| `scripts/lib/venueMotorStats/driftHealth.js` | 会場公式サイトのHTML構造変化を検知するための、日次スクレイピング結果の | updateVenueHealth, findDriftAlerts, STRUCTURAL_DRIFT_REASONS, DRIFT_ALERT_THRESHOLD_DAYS |
| `scripts/lib/venueMotorStats/parserUtils.js` | parserUtils - 会場公式サイトのモーター成績パーサー間で共通の変換・DOM操作 | normalizeText, toIntOrNull, toFloatOrNull, toStrictIntOrNull, parseBestTime ほか5件 |
| `scripts/lib/venueMotorStats/parsers/gamagori.js` | gamagori - 蒲郡専用パーサー（BOA-264） | parseGamagoriMotorTable |
| `scripts/lib/venueMotorStats/parsers/genericTable.js` | genericTable - 会場公式サイトのモーター成績テーブルの汎用パーサー（BOA-264） | parseGenericMotorTable, _internal |
| `scripts/lib/venueMotorStats/scrape.js` | 会場別のモーター成績の取得（会場ごとの parser）・行の組み立て・venue_motor_stats への書き込み。 | createParsers, parseMotorPage, scrapeVenueMotorStats, toMotorStatsRow, writeMotorStatsRows ほか1件 |
| `scripts/lib/venueMotorStats/venueConfig.js` | venueConfig - 会場別モーター成績スクレイピング設定（BOA-264） | VENUE_MOTOR_STATS_CONFIG, EXCLUDED_VENUES |
| `scripts/lib/venueMotorStatsJob.js` | 会場別モーター成績（B3、venue_motor_stats）の共通ラッパ向けハンドラー（tasks.md T4b-14-1）。 | runVenueMotorStatsJob, VENUE_MOTOR_STATS_CONCURRENCY |
| `scripts/lib/venueNames.js` | 会場コードの正準表。Node・Edge共通、副作用なし。 | VENUE_NAMES |
| `scripts/lib/venueParameters.js` | 会場別パラメータ | getVolatilityThreshold, getVenueType, VENUE_1COURSE_WIN_RATE, VENUE_1COURSE_AVG, VENUE_VOLATILITY_THRESHOLD ほか2件 |
| `scripts/lib/venueSummaryFacts.js` | 会場の常設の要約（V-22・V-46・V-47、src/data/venueSummaryStats.js）を作る分析の元の読み。race_facts・run_… | venueSummaryRacesFromFacts, fetchVenueSummaryRacesFromFacts |
| `scripts/lib/venueTechniquePeriod.js` | 会場の決まり手を期間（直近90日・直近365日）ごとに数える（BOA-430 思考アシスト、ADR 0088、マイグレーション 134）。 | addDays, periodRange, sourceRanges, fromLiveRow, fromArchiveRow ほか6件 |
| `scripts/lib/venueTechniquePeriodFacts.js` | 会場の決まり手の期間（venue_technique_period_stats、R-209）の元の読み。race_facts（ADR-0113）から、古い読み（… | liveRowsFromFacts, fetchVenueTechniquePeriodRowsFromFacts |
| `scripts/lib/venueYosouPageParser.js` | 徳山・三国の公式サイトの出走表のページ（/modules/yosou/）の選手コメントと印のパーサー（純関数。取得・DB に触れない） | parseTokuyamaSyussou, parseMikuniGroupSyussou, VENUE_YOSOU_PARSER_VERSION, VENUE_YOSOU_STATUSES |
| `scripts/lib/vercelIgnoreBuild.js` | Vercel の Ignored Build Step（vercel.json の ignoreCommand）の判定（BOA-908）。 | isSiteIrrelevant, shouldSkipBuild, IGNORED_DIRS, ALWAYS_BUILD |
| `scripts/lib/verifyRegistryDefaults.js` | verify-registry.json に行の無い verify-*（scripts/maintenance/ 直下）を、既定で tier=ci の項目として… | headGuards, withDefaultEntries |
| `scripts/lib/verifyRegistryOrder.js` | verify-registry.json の entries を script の名前の順に保つ（BOA-938）。 | registryOrderProblems, sortRegistryText |
| `scripts/lib/volatilityFactors.js` | イン崩れ因子（複合スコア・会場内パーセンタイル変換） | boat1StReason, calculateVolatilityComposite, toVolatilityPercentile |
| `scripts/lib/winningTechniques.js` | — | toTechniqueKey, getDefaultDistribution, TECHNIQUES, TECHNIQUE_NAMES |

## src/utils — 画面の純粋なユーティリティ

表示の整形・判定。DBアクセスは持たない。

| ファイル | 役割 | 主なexport |
| --- | --- | --- |
| `src/utils/accidentRate.js` | — | currentPeriodRange, computeAccidentStats, ACCIDENT_RATE_LINE, ACCIDENT_NEAR_POINTS, ACCIDENT_BADGE_MIN_STARTS |
| `src/utils/aiCopyPrompts.js` | race-ai-copy機能の質問の型（G1 の AI用にコピー 2/5）。 | normalizeAiCopyBets, getAiCopyPromptOptions, getAiCopyPromptText, getAiCopyPromptLabel, aiCopyFollowUpKeys ほか5件 |
| `src/utils/aiCopyText.js` | 「AI用にコピー」（BOA-194）の文面を組み立てる純関数（BOA-770）。 | formatJstDateTime, toMarkdownTable, buildTurnPredictionSection, buildPremiseLines, buildNotes ほか3件 |
| `src/utils/analogyAggregate.js` | 再 export だけのファイル。本体は `src/pure/analogyAggregate.js`。 | — |
| `src/utils/analogyContribution.js` | アナロジー・ファインダーの寄与度（BOA-271 FR-1）の純粋関数。 | sliceCandidates, resolveContributionSlice, themeEntries, roundToTotal, MIN_RACES ほか6件 |
| `src/utils/analogyFacts.js` | アナロジー・ファインダー v16「差がつく材料」（タブ1、BOA-271 spec FR-A）の純粋関数。 | rankPositions, todayPosition, todayValueRank, judgeGap, agreementVerdict ほか30件 |
| `src/utils/analogyFormat.js` | アナロジー・ファインダー v16 の表記（BOA-271 screens「純粋関数」）。 | fmtEntry, comboLabel, scopeName, fmtFactValue, splitSentences ほか8件 |
| `src/utils/analogyLayer.js` | 類似レースの層（そろえる条件）の説明文（BOA-271 spec B-3 の前半。plan「層の説明文の共用の関数」）。 | describeAnalogyLayer, layerKind |
| `src/utils/analogyOutlook.js` | アナロジー・ファインダー v16 の AIの見立て（spec FR-E）の表記。純粋関数。 | to100, directionText |
| `src/utils/analogyRaceContribution.js` | アナロジー・ファインダーのレースごとの寄与度（BOA-271 FR-1b、ADR 案（#1134「レースごとの寄与度」））: 6艇の TreeSHAP をテーマ… | aggregateRaceContribution, boatMostRaisedBy |
| `src/utils/analogyRaceFeatures.js` | アナロジー・ファインダーのレースごとの寄与度（BOA-271 FR-1b、ADR 案（#1134「レースごとの寄与度」））: DB の行からモデルの入力を作る純… | toFloat32, meanFloat32, rankMinAscending, windOffsetFor, windComponents ほか3件 |
| `src/utils/analogyRetention.js` | 龍神ソナーの保存ファイル（表示用と、STEP4 の元のレースの一覧）を残す日数（BOA-807、2026-10-13 オーナー決定: 2年）。 | SONAR_KEEP_DAYS, sonarKeepFrom, sonarExpired |
| `src/utils/analogyScenario.js` | アナロジー・ファインダー v16 の展開シナリオの定義（BOA-271。plan「定義」）。純粋関数。 | exhibitionForms, maedukeBoats, entryType, waveBand, windBand ほか23件 |
| `src/utils/analogySimilarDisplay.js` | 類似レースの33項目の表示（spec B-6・B-7「今日: …」と1件ずつの値）。純粋関数。 | similarRaceLink, gapOf, b1Rank, topBoat, itemValue ほか2件 |
| `src/utils/analogySimilarRerank.js` | アナロジー・ファインダー v16 の類似レースを、展示の後に並べ直す（BOA-271 tasks T4-1。plan「展示後の段」）。純粋関数。 | exhibitionVector, exhibitionBoats, candidateValues, rerankSimilar, exhibitionItemLevels ほか4件 |
| `src/utils/analogySonar.js` | 龍神ソナーの図の輪（承認モック sonar-tab v3）。外周＝今の件数で、内側の輪は決まった番目（5・10・25・50・100・200・400 のうち間が空… | sonarRings |
| `src/utils/analogyTips.js` | アナロジー・ファインダー v16 の吹き出しの文（spec B-8）。純粋関数 | boatTip |
| `src/utils/analogyTreeShap.js` | アナロジー・ファインダーのレースごとの寄与度（BOA-271 FR-1b、ADR 案（#1134「レースごとの寄与度」））: LightGBM の | contributions |
| `src/utils/analytics.js` | — | getCookieConsent, setCookieConsent, initAdSense, initTrackingIfConsented, initGA ほか19件 |
| `src/utils/assistEvents.js` | — | assistEventOf |
| `src/utils/assistModel.js` | 思考アシスト（BOA-430）の画面のモデル。純粋関数だけ（取得・描画はしない）。 | raceRound, sameClassScope, boardModel |
| `src/utils/assistSession.js` | 思考アシストの買い目などを、同じタブの中でレースごとに残す（sessionStorage）。 | parseAssistSession, loadAssistSession, saveAssistSession, ASSIST_SESSION_PREFIX, ASSIST_SESSION_MAX ほか1件 |
| `src/utils/assistSummary.js` | 思考アシスト（BOA-430）のレンズの要約・図の印・深掘りのモデル。純粋関数だけ（取得・描画はしない）。 | factsScope, factChips, factsEntry, axisWhyKinds, b1Usual ほか21件 |
| `src/utils/assistTheory.js` | 思考アシスト（BOA-430）のセオリーカードとガイドのモデル。純粋関数だけ（取得・描画はしない）。 | theoryCard, windBandLabel, guideSteps |
| `src/utils/attackDefenseCells.js` | 超展開データ（AttackDefenseTable）のセルの値の算出（純関数）。 | getTotalWins, isDefaultAttackDistribution, getCellValue, attackDefenseColumn, attackDefenseBand ほか2件 |
| `src/utils/bestOf.js` | 再 export だけのファイル。本体は `src/pure/bestOf.js`。 | — |
| `src/utils/blogChartContract.js` | ブログの図の契約（docs/design/blog-charts/contract.md、schemaVersion 1）の検査と読み出し。 | valueAxisMax, validateBlogChart, SCHEMA_VERSION, LANGS, KINDS |
| `src/utils/blogChartLoader.js` | 記事の Markdown にある図（<ryujin-chart src>）の JSON を、本文を描く前にまとめて取る。 | loadBlogCharts |
| `src/utils/blogChartPng.js` | ブログの図の PNG の書き出し（ADR 0099、docs/design/blog-charts/contract.md 8節）の固定の一覧と名前。依存なし・… | isPngResponse, BLOG_CHART_PNG_PRESETS, blogChartPngSize, BLOG_CHART_PNG_CREDIT, blogChartPngPath |
| `src/utils/blogChartTag.js` | ブログの図のタグ <ryujin-chart src="/blog-charts/<name>.json" rows="N"></ryujin-chart> の… | parseBlogChartLine, BLOG_CHART_TAG, BLOG_CHART_SRC_RE, BLOG_CHART_ROWS_RE, BLOG_CHART_ROWS_MAX |
| `src/utils/blogFaqSchema.js` | — | extractFaqItems, buildFaqPageSchema |
| `src/utils/blogLeadingH1.js` | 記事ファイル用の先頭 h1 だけを除き、画面の題は JSON の title にまとめる。 | stripBlogLeadingH1 |
| `src/utils/blogMarkdownSanitize.js` | ブログ記事（public/blog/*.md）を描く remark・rehype のプラグインと、HTML の許可リスト。 | blogRemarkPlugins, blogSanitizeSchema, blogRehypePlugins |
| `src/utils/botPageModel.js` | ボット向け HTML（ADR 0089）の中身を、/api/races/today の JSON から組む。 | assertTodayRacesJson, buildTopModel, buildVenueModel, TodayRacesShapeError |
| `src/utils/breadcrumbLd.js` | パンくずの BreadcrumbList（構造化データ）を組む。画面の Breadcrumb と、ボット向け HTML（ADR 0089）が同じ値を出す。 | isValidCrumbs, toBreadcrumbListLd |
| `src/utils/cautionEvents.js` | イン崩れ注意度（BOA-822 task 27）の GA4 のイベント。送る中身を決める純関数（assistEvents.js と同じ形）。 | cautionBandOf, cautionVisibleEvent, cautionClickEvent, CAUTION_SURFACES, CAUTION_TARGETS |
| `src/utils/chartDomain.js` | 展示タイムの推移グラフの縦軸（範囲と目盛り）（BOA-557）。 | exhibitionTimeAxis, exhibitionSparklineY, winRateAxis |
| `src/utils/colors.js` | カラーユーティリティ | getRecoveryColorClass, BOAT_COLORS, getBoatChipBackground, BOAT_LINE_COLORS, COLORS |
| `src/utils/competitionRank.js` | 同じ値は同じ順位にする順位（競技順位方式: 1, 2, 2, 4 …）（純関数、BOA-529）。 | competitionRank |
| `src/utils/courseBaseline.js` | ST考察の「同コース・同級別の平均との差」の算出（phase a FR-1） | indexBaseline, getBaselineCell, diffFromBaseline, diffTone, expectedBreakoutCount ほか1件 |
| `src/utils/dateUtils.js` | 日付ユーティリティ（フロントエンド用） | getNowHHMMJST, getTodayJST, formatTodayHeadingJST, getYesterdayJST, isRaceBeforeTodayJST ほか5件 |
| `src/utils/digestMetrics.js` | digestMetrics - 「本日のデータ一覧」（BOA-402）の指標計算（純関数） | computeSkillDelta, computePredicted, computeZScore, computeConsistency, computeFeaturedScore ほか12件 |
| `src/utils/errorMessage.js` | 例外から、画面のエラー状態に入れる文言を取り出す（BOA-668）。 | errorMessageOf |
| `src/utils/formatters.js` | フォーマット関数 | slashDate, formatCapturedAtJst, formatUpdatedAtJstParts, formatExhibitionSt, formatPercent ほか5件 |
| `src/utils/frontTaking.js` | 「イン屋」の判定（前付けの割合、BOA-1422・BOA-1250。#2169 の作り直し）。純関数で、DB・追加のクエリは持たない。 | frontTakingOfCounts, summarizeFrontTaking, FRONT_TAKING_MIN_RUNS, FRONT_TAKING_MIN_RATE |
| `src/utils/homeAiIntroFaq.js` | — | buildFaqItems, toFaqPageLd, isAssistShown |
| `src/utils/horizontalScrollHint.js` | 右に残っている幅がこれを超えたら「溢れている」とみなす（px）。「›」を出す、右に余白を足す、 | hscrollFadeWidth, horizontalScrollHintState, horizontalScrollStep, snapScrollTarget, tailPaddingFor ほか3件 |
| `src/utils/inCautionAccuracy.js` | /accuracy のイン崩れ注意度の段ごとの実績（BOA-822 task 24、screens S-5、plan §6）の表示用の値（純関数）。 | inCautionAccuracyView, MIN_RATE_N, pct1 |
| `src/utils/inCautionLevel.js` | BOA-822 イン崩れ注意度の段・帯の判定（生成 scripts/lib/inCaution.js と画面で同じ関数を使う）。 | pctOf, levelOf, rateCents, bandOf, bandRange ほか3件 |
| `src/utils/losingTechnique.js` | 会場の負けの決まり手（losing_technique_stats、90日・会場×枠）の行を枠ごとにまとめる（純関数）。 | groupLosingTechniqueRows |
| `src/utils/meetGrouping.js` | meetGrouping - 節（開催）のグルーピング共通ロジック | findMeetStartDate, seriesDayByDate, meetDaysFromRows, meetStartFromRows, groupCurrentMeetFromRows |
| `src/utils/meetPageModel.js` | 節ページ（/venue/:venueCode/meet/:startDate、BOA-682）の純関数。 | seriesCoveringDate, needsMeetSeries, meetLinkStartDateOf, meetBannerSeriesOf, seriesOfDate ほか9件 |
| `src/utils/motorFreshRate.js` | 新しいモーターの最初の開催で、公式の2連率が 0 のときに何を出すか（BOA-830、 | isWithinFreshMotorWindow, motorRateView, motorRate3View, FRESH_MOTOR_WINDOW_DAYS |
| `src/utils/motorGeneration.js` | モーターの世代（入れ替え単位）の判定。 | currentMotorGenerationStart, motorGenerationStartAsOf, isInMotorGeneration, isVenueRankSnapshotBeforeGeneration, formatGenerationDate ほか2件 |
| `src/utils/motorMeetParts.js` | 今節の部品交換。日付順に部品を並べ、プロペラは含めない。 | countMeetPartsChanges |
| `src/utils/motorPowerIndex.js` | モーターの機力指数（BOA-265）と、その集計の期間（BOA-329）の純関数（BOA-1245）。 | motorWindowFrom, computeMotorPowerIndex, computeVenueMotorPowerIndexes |
| `src/utils/motorUsage.js` | モーターの使用回数と「未使用（新モーター・実績なし）」の判定（BOA-702）。 | motorUsageCount, isUnusedMotor |
| `src/utils/nextOpenDate.js` | 非開催会場の「次開催日」を節（race_series）から求める（BOA-225）。 | computeNextOpenDates, formatMonthDay |
| `src/utils/oddsMath.js` | 再 export だけのファイル。本体は `src/pure/oddsMath.js`。 | — |
| `src/utils/originalExhibition.js` | オリジナル展示（BOATCAST、race_original_exhibition・_values）の行を画面の形にする（純関数）。 | shapeOriginalExhibition, ORIGINAL_EXHIBITION_KINDS |
| `src/utils/pageMeta.js` | トップ（/）と会場ページ（本日分 /venue/:code・過去日付 /races/:date/:code）の title・meta description・c… | getTopPageMeta, getTodayVenuePageMeta, venueMetaSummary, getTodayVenueBreadcrumbItems, getGrandPrixPageTitle ほか1件 |
| `src/utils/pastRate/count.js` | BOA-635「過去に発生した割合を見る」の数え方（docs/design/past-rate-check/spec.md FR-1・共通の数え方）。純粋関数。 | orderCombos, countPastRate, incompatibleForms, TYPES, TENKAI_TECHNIQUES ほか3件 |
| `src/utils/pastRate/label.js` | BOA-635 の定番／レアのラベル（docs/design/past-rate-check/spec.md FR-3）。純粋関数。 | subtypeOf, rateLabel, thresholdNote |
| `src/utils/pastRate/layer.js` | BOA-635 で layer API の応答を使えるかの判定（docs/design/past-rate-check/spec.md「データ（土台）」・pla… | hasLayerDate, usableLayer, layerKey, LAYER_FIRST_DATE, isTruncated |
| `src/utils/pastRate/slitRates.js` | スリット7形の全国の出現率（%、小数1桁）。BOA-635 の形の一覧に添える（spec FR-1）。 | SLIT_RATE_SOURCE, SLIT_RATES |
| `src/utils/pastRate/storage.js` | BOA-635 の端末内保存（docs/design/past-rate-check/spec.md FR-5）。純粋関数（storage は引数で受ける）。 | isValidEntry, loadEntries, saveEntry, entriesForRace, STORAGE_KEY ほか1件 |
| `src/utils/pitReportUrl.js` | ピットレポート（選手コメント）の公式URL導出と、取得対象レースの判定（BOA-379） | buildPitReportUrl, isPitReportCandidate, PIT_REPORT_GRADES, PIT_REPORT_MIN_RACE_NUMBER_NON_SG |
| `src/utils/pretestRows.js` | 前検タイム（`motor_pretest_stats`）の行の選び方（BOA-451 / phase a FR-4a） | shiftDate, pickMeetPretestByRacer, pickLatestPretestByRacer, PRETEST_LOOKBACK_DAYS |
| `src/utils/prevResult.js` | 前走（今節）の1マスの読み方（BOA-569 → BOA-610）。データ出走表（raceIndicators.jsx）と | finishMarkKeyOf, meetPrevRunState, meetPrevRunWhenParams |
| `src/utils/raceCancellation.js` | 開催中止・順延の判定を1箇所に集める。 | hasRaceResult, isRaceCancelled, isCancellationSuspected, CANCELLATION_CONFIRMED, CANCELLATION_TENTATIVE |
| `src/utils/raceDeadlineStatus.js` | — | getDeadlineDate, getDeadlineStatus, DEADLINE_STATUS |
| `src/utils/raceDetailHeading.js` | レース詳細（/race/:raceId）の見出し・title・description・canonical・パンくずの組み方。 | getStageChip, getRaceDetailHeading, getRaceDetailMeta, getRaceListLink, getRaceDetailBreadcrumbItems |
| `src/utils/raceEntrants.js` | レース詳細のタブの上の出走6艇（BOA-1189 GS01-c）の行。艇番順、選手名は空白を詰める。 | entrantRowsOf |
| `src/utils/raceId.js` | 再 export だけのファイル。本体は `src/pure/raceId.js`。 | — |
| `src/utils/raceListDisplay.js` | トップの会場カード（VenueGridCard）と会場ページのレースカード（RaceCard）が出す文字の組み方。 | venueNameOf, venueCardHeadline, gradeConfigOf, raceNumberLabel, deadlineValueText ほか2件 |
| `src/utils/raceOutcome.js` | レースの成立状態（通常・一部返還・不成立）と、返還艇・的中判定の可否を1箇所で決める（BOA-543）。 | getRaceOutcomeState, getRefundBoats, isBoatRefunded, isJudgeable, isBetJudgeable ほか11件 |
| `src/utils/raceResultUsable.js` | — | isUsableRaceResult, isNoRaceResult |
| `src/utils/raceSeriesText.js` | SNS の本文・題に入れる「何日目」と「大会名（SG・G1 だけ）」（BOA-1309、オーナー 2026-11-04「全ての SNS に日付・何日目・レース名… | jaSeriesT, seriesDayTextOf, seriesTitleOf, JA_SERIES_DAY, SERIES_TITLE_GRADES |
| `src/utils/raceStatus.js` | レース単位の状態（締切前/締切後・結果反映待ち/結果確定）を判定する。 | getRaceStatus, RACE_STATUS |
| `src/utils/raceTimeOfDay.js` | 1Rの発走時刻から開催時間帯（モーニング/デイ/サマータイム/ナイター/ミッドナイト）を | getTimeOfDay, getVenueTimeOfDay, TIME_OF_DAY |
| `src/utils/raceUrlState.js` | レース詳細の「どのタブ・どの艇を見ているか」を URL のクエリに載せる（BOA-493）。 | parseSonarParam, resolveInitialRaceTab, parseBoatParam, parseFirstParam, pageViewPath ほか7件 |
| `src/utils/raceView.js` | レース詳細と思考アシストの上部の切り替え（BOA-430 PR6、spec D-22・D-36 (6)）。 | readRaceView, writeRaceView, shouldOpenAssist, hasViewQuery, showNewBadge ほか2件 |
| `src/utils/racerConditionStats.js` | — | tallyWinPlaceShow, aggregateRacerConditionStats, STRONG_WIND_MS, RACER_CONDITION_MIN_RUNS |
| `src/utils/racerIndexPolicy.js` | 選手ページ（/racer/:racerId）を検索エンジンにインデックスさせるかの判定（集客レーン、2026-10-02）。 | isRacerIndexable, RACER_INDEX_GRADES, RACER_INDEX_ACTIVE_DAYS |
| `src/utils/racerName.js` | — | — |
| `src/utils/racerPagePath.js` | 選手ページの「STの推移」のアンカー（BOA-879） | ST_TREND_ID, racerPagePath |
| `src/utils/racerStats.js` | 予想バッチが保存する racerStats（predictions.feature_contributions.racerStats）を、 | toWakuRacerStats |
| `src/utils/racerVenueBoatStats.js` | 選手ページの会場×枠番×グレード×レース種別の絞り込み集計（純関数、BOA-1244）。 | toReturnRate, racerHistoryCutoff, aggregateRacerVenueBoatStats |
| `src/utils/seriesDayLabel.js` | 開催の何日目かの表示ラベル（BOA-488・1199）。 | getSeriesDayLabel, getVenueSeriesDayLabel |
| `src/utils/sgNowVenues.js` | トップの「SG開催中」帯に出す会場を決める（集客レーン、2026-10-02）。 | getSgNowVenues |
| `src/utils/share.js` | SNSシェア関数 | shareUrlFor, generateInCautionShareText, generatePredictionShareText, generateTurnHitShareText, generateResultShareText |
| `src/utils/shareEvents.js` | AI用にコピー・SNS シェアの GA4 のイベント（BOA-822 の計測、docs/design/in-collapse-caution/measureme… | aiCopyEventOf, raceShareEventOf, SHARE_CHANNELS, SHARE_KINDS |
| `src/utils/smallSampleRate.js` | 出走数が少ないときの率の出し方（BOA-513、2026-09-29 ファン4人のパネルで決定）。 | formatRateOrCount, powerIndexTone, formatPowerIndex |
| `src/utils/snsAutoSendStatus.js` | — | todayDay, rowTime, needsAttention, attentionRows, rowsOfDay ほか1件 |
| `src/utils/snsDraftDiff.js` | 投稿用の値だけ。署名URL・状態変更は本文差分に含めない。 | draftContent, characterDiff, numericDiff, compareDraftSnapshots |
| `src/utils/snsMonthCalendar.js` | — | calendarDay, calendarState, calendarRowDay, calendarVenue, calendarMonth ほか3件 |
| `src/utils/snsObservationCsv.js` | — | csvPublicationRange, buildObservationCsvRows, serializeObservationCsv, CSV_COLUMNS |
| `src/utils/snsObservations.js` | SNS観測の共通契約。ネットワーク・認証・環境変数に依存しない。 | validateObservation, validateProviderObservation, compareObservations, buildObservationUtm, buildYoutubeProfileUtm ほか2件 |
| `src/utils/stConsideration.js` | ST考察（安定率・出遅率・抜出）の算出（phase a FR-1） | deriveRaceStContext, computeStConsideration, computeStHistogram, getStHistory, STABLE_THRESHOLD ほか3件 |
| `src/utils/stDeviation.js` | 本番STと展示STのズレ（/本番ST − 展示ST/）。どちらかが無い（null・undefined）走は null。 | stDeviation |
| `src/utils/techniqueColors.js` | 決まり手の色（グラフの棒・帯・凡例の点）。色そのものは design-tokens.css の | sortTechniquesOfficial, techniqueColor, attackTechniqueColor, OFFICIAL_TECHNIQUE_ORDER |
| `src/utils/theme.js` | — | getTheme, setTheme, subscribe |
| `src/utils/todayCourseWin.js` | /today の X 投稿の型 b（v2「今日走る選手のコース別1着率」、hq 2026-10-27 オーナー決定）の材料（純関数）。 | minRunsFor, normalQuantile, binomialUpperTail, courseWinRowsFromJson, buildCourseWinNotes ほか14件 |
| `src/utils/todayRaces.js` | get_today_races（RPC。Edge API /api/races/today はこの結果をそのまま返す）の出力を、画面の形に整える。 | transformTodayRaces |
| `src/utils/trendDateLayout.js` | `MeetSparkline` の viewBox の幅と左右の余白。日付の見出しを点と同じ横位置に置くため共有する | dayTickLabels, sparkLeftPercent, dayCenter, layoutTrendByDate, SPARK_VIEW_W ほか1件 |
| `src/utils/turnPrediction.js` | 決まり手ユーティリティ（フロントエンド用） | pickHitPattern, techniqueDiffers, isAsPredicted |
| `src/utils/turnTimeVenues.js` | オリジナル展示の「まわり足」が会場独自の計測で、他場と値の水準が違う会場（会場コード）。 | hasDistinctTurnTime, DISTINCT_TURN_TIME_VENUE_CODES |
| `src/utils/venueMotorRanking.js` | 会場のモーターの順位と並べ替え（純関数、BOA-428）。 | rankBy, sortMotorRows, formatMotorRate, formatSlashDate, currentSeriesRiders ほか3件 |
| `src/utils/venuePayoutStats.js` | 会場ごとの配当・逃げの集計（純関数、BOA-1242）。 | tallyVenuePayouts, venuePayoutRates, rankVenuesByPayout, HIGH_PAYOUT_YEN |
| `src/utils/venuePlaceRates.js` | 会場特徴カードの「もっと詳しく」（BOA-269）の集計。 | placeRatesByBoat, techniqueBreakdown, nationalWinRateByBoat, groupWinningTechniqueRows, poolTechniqueCounts ほか1件 |
| `src/utils/venueSeriesTitle.js` | — | — |
| `src/utils/venueSummary.js` | 会場ページ（/venue/N）の見出しの直下に置く常設の要約2行（BOA-1189 GS02-b、2026-10-31 オーナー決定）。 | venueSummaryLines, venueSummaryPeriod, formatCount, formatRate |
| `src/utils/venueUtils.js` | — | VENUE_CODE_TO_BLOG_ID, getVenueBlogId, getVenueGuidePath |
| `src/utils/volatilityHighlights.js` | ホームの「本日のイン崩れ注意度ハイライト」で、「イン崩れ注意（高）」と「本命有利」に出すレースを選ぶ | pickVolatilityHighlights |
| `src/utils/volatilityLevel.js` | getVolatilityLevel - イン崩れ指数（percentile）からレベルを判定する共通ヘルパー | getVolatilityLevel, volatilityDisplayValue |
| `src/utils/weatherInfo.js` | weatherInfo - 直前情報タブの気象カード向けラベル変換（BOA-304） | translateWeather, weatherIcon, translateWindDirection, formatObservedTime |
| `src/utils/webShare.js` | Web Share API 対応判定ヘルパー | canShareVideo, shareVideoFile, downloadFileBlob |
| `src/utils/wilson.js` | 再 export だけのファイル。本体は `src/pure/wilson.js`。 | — |
| `src/utils/windDirection.js` | 風向の表示（BOA-819）。 | trueWindDirection, windRelation, WIND_DIRECTIONS, VENUE_WIND_OFFSET_DEG |

## src/services — 画面のデータ取得

Supabaseへのクエリ。クライアントの生成は supabaseClient.js に一本化されている（ADR-0069）。

| ファイル | 役割 | 主なexport |
| --- | --- | --- |
| `src/services/adlerModel.js` | アドラー予想 共有モデルロジック（純粋関数のみ） | rankPermutations |
| `src/services/adlerService.js` | アドラー予想 データ取得・推論サービス | getAdlerModelInfo, getAdlerPredictions |
| `src/services/adminRulePerformance.js` | 管理画面（/admin/rules）の運用成績（全体・ルール別・週別）の取得と整形（BOA-567） | shapeRulePerformance, fetchRulePerformance |
| `src/services/adminRuleService.js` | 管理者向けルール分析サービス | getRuleApplicationHistory |
| `src/services/analogyFeedback.js` | 龍神ソナー（BOA-271）の「画面の中の声」を analogy_feedback に送る（docs/db-migration/143_analogy_feed… | sendAnalogyFeedback, sendSiteFeedback |
| `src/services/analogyService.js` | アナロジー・ファインダー（BOA-271）のデータ取得。 | getAnalogyContribution, getRaceSt30, getAnalogyFacts, getAnalogyLayer, getAnalogySimilar ほか2件 |
| `src/services/bundleQueries.js` | — | openRaceBundle, bundleFetch, closeRaceBundle |
| `src/services/cacheQueries.js` | — | abandonRequest, withCache, clearCache, setRequestScope, inflightFor ほか2件 |
| `src/services/core.js` | — | chunkArray, requireRows, fetchAllByIn, isPastRace, fetchVenueWinRates ほか5件 |
| `src/services/currentMeetEntries.js` | 選手の今節の走（同じ会場・同じモーター）を特定する取得（BOA-861）。 | fetchCurrentMeetRaceEntries |
| `src/services/fetchAllPages.js` | .range() のページを、短いページが返るまで読み続けて全件を返す（BOA-1051）。 | fetchAllPages, fetchAllInChunks |
| `src/services/liveOddsService.js` | オッズのライブ取得（BOA-487）。/api/odds/live を呼ぶ。 | fetchLiveOdds, LIVE_PAGE_OF_BET_TYPE, LiveOddsError |
| `src/services/meetExclusion.js` | 再 export だけのファイル。本体は `src/pure/meetExclusion.js`（開発効率の計画 段3、pure の根へ移した）。 | — |
| `src/services/meetQueries.js` | — | getCurrentMeetFlyingBoats, getRaceMeetPrevRuns, getRacerMeetExhibitionTrendBefore, getMeetOriginalExhibitionByRaceBoat, getMeetExhibitionRunsOfRace |
| `src/services/meetQueries2.js` | — | getMeetScoreboard |
| `src/services/meetQueries3.js` | — | getMeetPage |
| `src/services/meetQueries4.js` | — | — |
| `src/services/moriartyService.js` | — | getMoriartyStats, getMoriartyRecommendations, getMoriartyROIHistory, getMoriartyVenueBreakdown, getMoriartyCalibrationData |
| `src/services/motorQueries.js` | — | findBoatColumnIndex, courseOfBoat, toMaintenanceResult, beforeKey, includeKey ほか9件 |
| `src/services/motorQueries2.js` | — | fetchPretestByRacer, getMotorPowerIndex, getMotorPowerIndexes, getRaceMotorFreshness, getMotorUsageHistory |
| `src/services/motorQueries3.js` | — | getVenueMotorStats, getRaceMotorBreakdown, getVenueMotorChampionshipHistory, fetchVenueMotorSnapshot, getVenueMotorSnapshot |
| `src/services/motorQueries4.js` | — | getVenueMotorRanking, getVenueMotorRanks, fetchVenueMotorList, getVenueMotorList |
| `src/services/motorQueries5.js` | — | getMotorWakuStats, getMotorRacerWakuStats, getMotorConditionTrend |
| `src/services/motorQueries6.js` | — | getMotorPartsHistory, getRaceMotorMaintenanceBreakdown |
| `src/services/motorQueries7.js` | — | getRacerCurrentMotorStatus |
| `src/services/motorQueries8.js` | — | getMotorGenerationRuns |
| `src/services/motorQueries9.js` | — | fetchVenueMeetMotors, getVenueMeetMotors |
| `src/services/mycroftService.js` | マイクロフト予想 データ取得サービス | venueName, getMycroftModelInfo, getMycroftPredictions |
| `src/services/poirotService.js` | — | getPoirotPredictions |
| `src/services/predictionQueries.js` | — | buildFetchFailedPredictions, buildRaceResult, generateReasoning, VENUE_NAMES |
| `src/services/predictionQueries2.js` | — | fetchPredictions, getPredictions |
| `src/services/predictionQueries3.js` | — | getAccuracy, getUnifiedModelAccuracy |
| `src/services/predictionQueries4.js` | — | getUnifiedVolatilityAccuracy, getInCautionAccuracy, getUnifiedTrifectaReference |
| `src/services/predictionQueries5.js` | 5号艇・6号艇アラート（外枠が絡みやすいレース）の取得。docs/design/outer-boats-alert/plan.md §5。 | fetchAbsentRows, finishMapOf, getOuterAlertDay, getOuterAlertBoatsDay, getAiPicksDay ほか6件 |
| `src/services/predictionQueries6.js` | 展示の後に計算し直した AI 予想（outer_alert_live、ADR-0117）の取得。締切の前に行が増えるのでキャッシュしない。 | getOuterAlertLive, dropExhibitionCardCache, getOuterAlertLiveDay |
| `src/services/raceQueries.js` | — | raceOddsCacheTtl, getRaceWinnerCourses, abandonRaceEntryOfficialRatesBreakdown, getRaceEntryOfficialRatesBreakdown, getRaceRacerFormBreakdown ほか2件 |
| `src/services/raceQueries2.js` | — | getRaceExhibitionTimeBreakdown, getRaceEntryWeights, getRaceExhibitionBasics, getRaceRacerStats, getRaceOfficialAvgSt ほか1件 |
| `src/services/raceQueries3.js` | — | getRaceFinalOdds, getRaceEntriesDetail, getRaceResultSummary, getRaceRacerBoatReturnRate, getRaceTechniqueProfileBreakdown |
| `src/services/raceQueries4.js` | — | getRaceStartTimings, getRacePitReport, getRaceOriginalExhibition, getRaceEntryRacers, getRaceEntryLabelFacts ほか2件 |
| `src/services/racerQueries.js` | — | getRacerLatestRow, getRacerFormTrend, getRacerFormSummary, getRacerTechniqueProfile, getRacerAggregatedStats ほか5件 |
| `src/services/racerQueries10.js` | — | getExhibitionReliabilityRuns |
| `src/services/racerQueries11.js` | — | getAllRacersPeriodStatsForRank, getAllRacersTermStatsForRank, RANK_PERIOD_COLUMNS, RANK_TERM_COLUMNS |
| `src/services/racerQueries12.js` | — | getRacerTechniqueRows, getRacerCourseExpected |
| `src/services/racerQueries13.js` | — | getRacerRunsTables |
| `src/services/racerQueries14.js` | /my の「この1週間に水神祭を迎えた新人」の取得（領域: racer）。 | getSuijinsaiWeek |
| `src/services/racerQueries15.js` | — | fetchRacerEntriesSince, getRacerEntryKeys, getRacerEntryKeysWithin, getRacerRaceRows, getRacerResultRows |
| `src/services/racerQueries16.js` | — | getRacerPopularityRows |
| `src/services/racerQueries2.js` | — | getRacerVenueStats, getRacerScopedRaceStats, getRacerRaceHistory |
| `src/services/racerQueries3.js` | — | getRacerBoatReturnRate, getStDeviationTrend, getExhibitionTimeTrend, getTodaysRacerFormRanking, getRaceTrifectaPayouts |
| `src/services/racerQueries4.js` | — | getRacerPeriodStats, getRacerAccidentRecords, fetchRacerScopedRunsOrNull, fetchRacerFrontTakingCountsOrNull |
| `src/services/racerQueries5.js` | — | getRacerPageData, getRacerAllPeriodStats, getRacerStats, getRookieYearsByRacer, getRacerRookieYear ほか1件 |
| `src/services/racerQueries6.js` | — | getRacerTodayRuns, getRaceFrontTakingByRacer, getRacerLatestEntry, getRacerFlyingMaterial |
| `src/services/racerQueries7.js` | — | getRacerMeetMotors, getRacerTermStats, getRacersTermStats |
| `src/services/racerQueries8.js` | — | getExhibitionTimeRuns, getStRuns |
| `src/services/racerQueries9.js` | — | getRacersFinalWinRows, getRacerStRankingRows, getRacerRecentFormRows |
| `src/services/racerRaceHistoryRows.js` | 選手の出走履歴の行（getRacerRaceHistory の返り値）の整形（純関数）。 | isUnrankedFinishMark, buildRacerRaceHistoryRows |
| `src/services/racerScopedRaceRows.js` | 選手の走ごとの行（getRacerScopedRaceStats の返り値）の整形（純関数）。 | buildRacerScopedRaceRows |
| `src/services/ruleMatchService.js` | 会場別ルールマッチングサービス | getMatchingRules, getBetTypeName, getReliabilityName, getVenueName, getTodaysMatchingRaces ほか1件 |
| `src/services/scheduleQueries.js` | — | getRaces, getUpcomingSeries, fetchSeriesOfDate, getSeriesOfDate, getAvailableDates ほか4件 |
| `src/services/scheduleQueries2.js` | /today の紹介の行に添える結果の取得（docs/design/today-results/design.md §2）。 | getDigestRaceResults |
| `src/services/sherlockModel.js` | シャーロック予想 共有モデルロジック（純粋関数のみ） | mean, buildFeatures, softmax, predictConditionalLogit, impliedProbs ほか5件 |
| `src/services/sherlockService.js` | シャーロック予想 データ取得・推論サービス | getSherlockModelInfo, getSherlockPredictions |
| `src/services/snsHubService.js` | — | importPreviewBundle, getDrafts, getApprovers, approveDraft, getBlogPrPreview ほか16件 |
| `src/services/supabaseClient.js` | Supabase クライアント（フロントエンド用） | supabase |
| `src/services/venueQueries.js` | — | getVenueTechniquePeriodStats, getVenueCharacteristics, getNationalAverageOutcomeDistribution, fetchOutcomeDistribution, getOutcomeDistribution ほか3件 |
| `src/services/venueQueries2.js` | — | getTodaysVenueRanking, getTodaysVenueRates, getVenueDaySummary, fetchVenueDaySummary, getVenueFirstWinRateRanking ほか3件 |
| `src/services/venueQueries3.js` | — | getNigeSimulation, getNigeOutcomeDistribution, getExhibitionTimeTopStats, getVenueGradeBoatStats, getVenuesWithGradeStats ほか7件 |
| `src/services/venueQueries4.js` | — | getCourseRateBaseline, getWakuNariBaseline |
| `src/services/venueQueries5.js` | — | getTodaysVenueTrend |
| `src/services/watsonService.js` | ワトソン予想 データ取得サービス | getWatsonModelInfo, getWatsonPredictions |

---

対象 924 ファイル / export 4894 件。
