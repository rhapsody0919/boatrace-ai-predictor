<!-- inventory: what=部品化の指標（選手ページ・分析ツール・モーター）; key=行ID（racer-・tool-）; as-of=2026-11-23 -->

<!-- 部品化の指標の棚卸し（選手ページ・分析ツール・モーター、元の racer-tools.md の 1〜279 行）-->
> 2026-11-23 時点のコードを読んで作った棚卸し（元にした SHA は記録していない）。窓・数字・件数は未検証の写し。正本は [../catalog.md](../catalog.md) とコード。2026-11-29 に repo の外の共有フォルダから移した。

# 指標の棚卸し: 選手ページ・分析ツール・モーターの画面

- 範囲: `/racer/:racerId`（src/pages/RacerProfile*.jsx、src/components/racer/**）、`/racers`（一覧）、`/winning-technique` の20タブ（src/components/analysis/**、組は analysisTabGroups.js）。モーターは分析ツールの「モーター調子」「モーターランキング」と、選手ページの「今節のモーター状況」。
- 読んだ入口: ルートは src/AppRouter.jsx:208（winning-technique）・:223（racer/:racerId）・:226（racers）。呼び先は src/services/{racer,motor,venue,race}Queries*.js、src/pure、src/utils、scripts/daily|analysis（定義の確認のみ）。本番 DB は見ていない。
- 件数: 選手ページ・一覧 racer-01〜racer-82（82行）、分析ツール tool-01〜tool-119（119行）。計201行。うち「1着率・2連率・3連率（＋出走数）」を同じ計算で1行にまとめた行が約15ある（展開すると約250指標、概算）。

## 読み方（略記・規約）

- 出所の略: RE=race_entries、RR=race_results、RST=race_start_timings、ED=exhibition_data、RC=race_conditions、RPS=racer_period_stats（公式の期別成績）、VMS=venue_motor_stats（会場公式サイトのモーター成績）。
- 「窓730日」=racerHistoryCutoff()（src/utils/racerVenueBoatStats.js:25）。DB の開始が 2025-12-02 のため実質「2025年12月以降」（画面に直書き）。「90日」=今日から90日前（ブラウザの時刻、UTC の日付）。
- 種類: 公式=公式サイトの値そのまま／集計=当社が数えた／見立て=龍神のモデル・判定（注意度・機力指数の評価文・部品交換の良否など）。
- 主語の「艇番」は枠（出走表の番号）、「進入コース」は実際に入ったコース。前付けで入れ替わるので混ぜない。両方を混ぜている所は「重なり・食い違い」欄と末尾の食い違いに書いた。
- 今の見せ方: 6艇を比べる表／1人・1艇の一覧の表／構成の棒／推移のグラフ／札・バッジ／文／その他。
- 分析ツールの絞り込み（会場・期間・条件）は出所欄に「条件:」で書いた。「本日開催の会場・レース」を選ぶタブは、`?venue_code=&race_id=` のディープリンクなら過去レースも開く（useVenueRaceSelector.js）。
- 「最良の判定」は bestOf（src/pure/bestOf.js:21。同値は全部、全艇同値・値なしなら無し、表示と同じ桁で比べる）。
- 未確認は「未確認」と書いた。バッチの中身まで読んでいない物は出所欄にそう書いた。

## A. 選手ページ `/racer/:racerId`

| ID | 指標名（画面の字） | 種類 | 主語 | 画面（部品:行） | 計算 | データの出所 | 書き方 | 比べ方 | 今の見せ方 | 見立ての材料 | 重なり・食い違い |
|---|---|---|---|---|---|---|---|---|---|---|---|
| racer-01 | 級（A1/A2/B1/B2） | 公式 | 選手 | RacerProfileHeader.jsx:56、RacerSummaryBlock.jsx:97 | getLatestEntry（racerQueries5.js:49） | RE の最新出走1行の grade（ADR-0023）。racer_profiles.grade_at_scrape は使わない | 文字そのまま。無ければ出さない | 判定なし | 札・バッジ | — | racer-33（期で決まった級）・racer-75（一覧の級）は出所が別（racer_period_stats／racer_grade_cache） |
| racer-02 | 「イン屋」の札 | 見立て | 選手 | RacerProfileHeader.jsx:57、RacerFrontTaking.jsx:49-56（札の理由の文） | summarizeFrontTaking・isInyaRate（src/utils/frontTaking.js:70・:44-48） | getRacerScopedRaceStats（racerQueries2.js:246）。窓730日。母数は2〜6号艇で進入コース（RR.actual_course_N）が記録された走 | 札のみ。無ければ出さない | 走数20以上かつ前付け割合30%以上で札（FRONT_TAKING_MIN_RUNS=20・MIN_RATE=30。根拠は未確認） | 札・バッジ | 前付け走数・母数 | レース詳細の札と同じ判定（getRaceFrontTakingByRacer、racerQueries6.js:74。範囲外・未読） |
| racer-03 | 前付け N%（M走中K走） | 集計 | 選手（進入コース） | RacerSummaryBlock.jsx:83、RacerFrontTaking.jsx:28-33 | summarizeFrontTaking（frontTaking.js:70） | 同上。前付け=枠番より内のコースに入った走。1号艇は母数に入れない | 割合は整数%（toFixed(0)）。前付け0走の選手は要約に出さない | 判定なし | 文 | — | 母数は actual_course（K ファイル、当日は未記入）。racer-68（レース一覧の進入）は RST.entry_course を先に使う別の出所 |
| racer-04 | コース別の前付け回数（N コース K回） | 集計 | 進入コース | RacerFrontTaking.jsx:35-45 | summarizeFrontTaking の byCourse（frontTaking.js:30-38） | 同上 | 「Nコース K回」。0回のコースは出さない | 判定なし | 1人・1艇の一覧の表（リスト） | — | racer-03 の内訳 |
| racer-05 | 今日の出走（N走）: 号艇・会場・R・締切時刻 | 公式 | 艇番 | RacerTodayRuns.jsx:144-150、RunRow :107-129 | buildRacerTodayRuns（src/pure/racerTodayRuns.js:30） | getRacerTodayRuns（racerQueries6.js:26）。RE（今日のrace_id）・races.start_time・RR・RC。条件: JST の今日 | 「N号艇」の色チップ・「会場 NR」・「HH:MM締切」 | 判定なし | 1人・1艇の一覧の表 | — | 走が0・失敗なら節ごと出さない |
| racer-06 | 発走後の札（n着／不成立／返還／結果） | 集計 | 艇番 | RacerTodayRuns.jsx:112 | finishLabelOf（racerTodayRuns.js:18） | RR.rank1〜6・race_status・refund_boats | 着順があれば「n着」。F・L・欠は「返還」にまとめる（3つを分けられない） | 判定なし | 札・バッジ | — | 公式の着欄の記号（落・転・妨）は「結果」に畳む |
| racer-07 | 「会場 N日目」 | 公式 | 会場 | RacerTodayRuns.jsx:145-146 | todayRunsMeetLabel（racerTodayRuns.js:49） | RC.series_day（スクレイプ） | 「桐生 3日目」 | 判定なし | 文 | — | — |
| racer-08 | N コース（公式3期）: 1着 X%・2連対率 Y%・Z走 | 集計 | 艇番→コースとして読む（今日の枠のコース成績） | RacerTodayRuns.jsx:95・:102-103（ContextCell） | courseCell（src/pure/racerTodayContext.js:22）＋buildCourseRows（racerOfficialPeriodStats.js:90） | RPS の直近3期のコース別列（c{N}_entries・p1・p2）。条件: 今日の最初の未発走の走の枠 | 30走以上は「1着 X.X%」＋「2連対率 Y.Y%・Z走」（切り捨て1桁）。30走未満は「Z走中1着M回」。10走未満は出さない | 母数30未満は率を出さない（SMALL_RUNS=30、根拠は docs/knowledge/number-wording.md と文書にある。未読） | 1人・1艇の一覧の表 | — | 枠番どおりに入る前提でコース値を引く（racerTodayContext.js 冒頭に明記）。racer-35〜37 と同じ元データ・別の整形 |
| racer-09 | 〈会場〉の当地（直近2年）: 1着 X%・2連率 Y%・Z走 | 集計 | 選手×会場（艇番は問わない） | RacerTodayRuns.jsx:96-97 | venueCell（racerTodayContext.js:34）＋aggregateRacerVenueBoatStats（racerVenueBoatStats.js:46） | getRacerRaceHistory（racerQueries2.js:294）の窓730日。条件: 今日の会場 | 30走以上は率、未満は「Z走中1着M回・2着以内K回」、0は「出走なし」 | 30走未満は率を出さない | 1人・1艇の一覧の表 | — | racer-51（会場別成績の表）と同じ元の履歴、別の見せ方。「2連率」と「2連対率」の呼び名が行によって違う |
| racer-10 | 今節の着順（例 1 3 2） | 集計 | 選手 | RacerTodayRuns.jsx:98-99 | meetFinishes（racerTodayContext.js:56） | 同じ履歴。今日の会場の今日より前の走を日付の間が2日以内の間だけ遡る | 着を空白区切り。着順なしは記号 | 判定なし | 文 | — | 節の判定は「2日以内の連続」の目安（中止を挟む）。race_series は使わない（racer-42 は race_series.end_date を使う） |
| racer-11 | 〈日付〉の出走表 勝率 | 公式 | 選手 | RacerSummaryBlock.jsx:67 | latestEntryLine（src/pure/racerLatestEntry.js:25） | getRacerLatestEntry（racerQueries6.js:105）。RE 最新1行の win_rate。0.00（新人）は出さない | 小数2桁 | 判定なし | 文 | — | 出走表の全国勝率は直近6か月の窓（同ファイル冒頭の公式照合）。racer-14（公式の期別）とは窓が違う。racer-45・racer-50・tool-67・tool-100 は同じ RE の別の読み |
| racer-12 | 2連率（出走表） | 公式 | 選手 | RacerSummaryBlock.jsx:68 | latestEntryLine（racerLatestEntry.js:25） | RE 最新1行の global_2rate | 小数1桁%（toFixed(1)） | 判定なし | 文 | — | racer-15（公式期別の2連対率）と窓が違う |
| racer-13 | F数（出走表） | 公式 | 選手 | RacerSummaryBlock.jsx:69-71 | latestEntryLine（racerLatestEntry.js:25-35） | RE 最新1行の f_count。2026-09-21以降かつ今日と同じ期のときだけ出す | 「F2」（強調）。期をまたぐ・古いときは出さない（0とも書かない） | 判定なし | 文 | — | racer-16・racer-48・racer-67 と別の F |
| racer-14 | 勝率（公式 期の名前） | 公式 | 選手 | RacerSummaryBlock.jsx:99-105 | buildRacerSummary（racerOfficialPeriodStats.js:173） | getRacerAllPeriodStats（racerQueries.js:245）。RPS の最新の「出走のある期」 | 小数2桁。出走表の行があるときは小さく淡く出す | 判定なし | 文（定義リスト） | — | racer-25 と同じ値（最新期）。racer-11 とは窓が違うと注記済み |
| racer-15 | 2連対率（公式 期の名前） | 公式 | 選手 | RacerSummaryBlock.jsx:106-114 | buildRacerSummary | RPS.top2_rate | 小数1桁%（toFixed(1)） | 判定なし | 文 | — | racer-26 と同じ値。racer-12 とは窓が違う |
| racer-16 | F（公式 期の名前） | 公式 | 選手 | RacerSummaryBlock.jsx:115-118 | buildRacerSummary（c{N}_f の和。列が全部NULLなら出さない） | RPS.c1_f〜c6_f | 整数。最も淡く出す | 判定なし | 文 | — | racer-13（出走表）・racer-48（F率）と別の F |
| racer-17 | 優出 N・優勝 M（〈期〉からの和） | 公式 | 選手 | RacerSummaryBlock.jsx:128 | buildRacerSummary（全取り込み期の和） | RPS.finals・wins | 整数。期の名前は取り込んだ最古の期から組む | 判定なし | 文 | — | racer-30・31 は期ごと。「優勝戦進出・優勝」の定義は未確認 |
| racer-18 | 登録番号 | 公式 | 選手 | RacerProfileCard.jsx:48 | — | URL の racerId | 数字 | — | 1人・1艇の一覧の表（事実の欄） | — | /racers には列が無い |
| racer-19 | 支部 | 公式 | 選手 | RacerProfileHeader.jsx:51-55、RacerProfileCard.jsx:50 | — | racer_profiles.branch（getRacerPageData）。racerQueries5.js:25 | 「〇〇支部」 | — | 札・バッジ | — | racer-78（一覧）と同じ元 |
| racer-20 | 出身地 | 公式 | 選手 | RacerProfileCard.jsx:51 | — | racer_profiles.hometown | 文字（折りたたみの中） | — | 1人・1艇の一覧の表 | — | racer-80（一覧） |
| racer-21 | 登録期 | 公式 | 選手 | RacerProfileCard.jsx:52 | — | racer_profiles.registration_period | 「99期」 | — | 1人・1艇の一覧の表 | — | racer-79（一覧） |
| racer-22 | 生年月日 | 公式 | 選手 | RacerProfileCard.jsx:49（formatBirthDate :4-8） | — | racer_profiles.birth_date | 「2000年1月2日」 | — | 1人・1艇の一覧の表 | — | 一覧は「年齢」に変換（racer-77） |
| racer-23 | 身長・体重 | 公式 | 選手 | RacerProfileCard.jsx:54-59 | — | racer_profiles.height_cm・weight_kg | 「cm / kg」 | — | 1人・1艇の一覧の表 | — | 一覧は別列（racer-81・82） |
| racer-24 | 血液型 | 公式 | 選手 | RacerProfileCard.jsx:60 | — | racer_profiles.blood_type | 文字 | — | 1人・1艇の一覧の表 | — | — |
| racer-25 | 期別 勝率（表と折れ線） | 公式 | 選手 | RacerOfficialStats.jsx:46・:70・:247-249、RacerOfficialStatsChart.jsx:50-59 | buildPeriodRows（racerOfficialPeriodStats.js:47）＋winRateAxis | RPS.win_rate。取り込んだ全期（最大15期）。出走0の期は「出走なし」 | 小数2桁。折れ線の縦軸は値の幅いっぱいにせず整数刻み | 判定なし。「調子」や矢印は付けない決め（同ファイル冒頭） | 推移のグラフ＋1人・1艇の一覧の表 | — | racer-14（最新期）・racer-45（出走表の勝率）と別窓 |
| racer-26 | 期別 2連対率 | 公式 | 選手 | RacerOfficialStats.jsx:47・:71 | buildPeriodRows | RPS.top2_rate | 小数1桁%（切り捨て、pct :24-25） | 判定なし | 1人・1艇の一覧の表 | — | racer-15 と同じ値 |
| racer-27 | 期別 3連対率 | 集計 | 選手 | RacerOfficialStats.jsx:48・:72 | buildPeriodRows（(1着+2着+Σc{N}_p3)÷出走。コース別列が全部NULLの期は出さない） | RPS.first_count・second_count・c{N}_p3 | 小数1桁%（切り捨て） | 判定なし | 1人・1艇の一覧の表 | — | 公式の列ではなく当社が足した値 |
| racer-28 | 期別 出走 | 公式 | 選手 | RacerOfficialStats.jsx:49・:73 | buildPeriodRows | RPS.starts | 整数 | 判定なし | 1人・1艇の一覧の表 | — | — |
| racer-29 | 期別 1着 | 公式 | 選手 | RacerOfficialStats.jsx:50・:74 | buildPeriodRows | RPS.first_count | 整数 | 判定なし | 1人・1艇の一覧の表 | — | — |
| racer-30 | 期別 優出 | 公式 | 選手 | RacerOfficialStats.jsx:51・:75 | buildPeriodRows | RPS.finals | 整数 | 判定なし | 1人・1艇の一覧の表 | — | racer-17（和） |
| racer-31 | 期別 優勝 | 公式 | 選手 | RacerOfficialStats.jsx:52・:76 | buildPeriodRows | RPS.wins | 整数 | 判定なし | 1人・1艇の一覧の表 | — | racer-17（和） |
| racer-32 | 期別 平均ST | 公式 | 選手 | RacerOfficialStats.jsx:53・:77 | buildPeriodRows | RPS.avg_st | 小数2桁。無ければ「-」 | 判定なし | 1人・1艇の一覧の表 | — | racer-47（同じ列を今日の期で引く）・racer-38（コース別）・racer-49・racer-57 と別の平均ST |
| racer-33 | この期で決まった級（適用 期間） | 公式 | 選手 | RacerOfficialStats.jsx:54・:80-85 | buildPeriodRows（applied=periodAppliedLabel） | RPS.grade | 「A1」＋小さく「適用 2026/7〜12」 | 判定なし | 1人・1艇の一覧の表 | — | racer-01（最新出走の級）と別の出所 |
| racer-34 | 進入コース別 進入（走数） | 公式 | 進入コース | RacerOfficialStats.jsx:157・:168 | buildCourseRows（racerOfficialPeriodStats.js:90） | RPS.c{N}_entries の直近3期合算（出走のある期を新しい順に3）。条件: 出走0の期は数えない | 整数。0は「進入なし」 | 判定なし | 1人・1艇の一覧の表 | — | 母数。合算の期が連続しないときは見出しに「出走のない期を除く」 |
| racer-35 | 進入コース別 1着率 | 集計 | 進入コース | RacerOfficialStats.jsx:158・:169 | buildCourseRows（Σp1÷Σ進入） | RPS.c{N}_p1・entries | 小数1桁%（切り捨て）。10走未満は「-」、10〜29走は「参考」を添える | 判定なし。信頼度の線は racer-39 | 1人・1艇の一覧の表 | — | racer-08 と同じ元データ |
| racer-36 | 進入コース別 2連対率（棒＋表） | 集計 | 進入コース | RacerOfficialStats.jsx:130-150・:159・:170-173 | buildCourseRows（(Σp1+Σp2)÷Σ進入） | RPS.c{N}_p1・p2・entries | 棒は 0〜100% の幅。「2連対率 X%（参考）・進入N走」 | 判定なし | 構成の棒＋1人・1艇の一覧の表 | — | 棒の幅は絶対値（他の選手と比べる基準線は無い） |
| racer-37 | 進入コース別 3連対率 | 集計 | 進入コース | RacerOfficialStats.jsx:160・:174-177 | buildCourseRows | RPS.c{N}_p1〜p3 | 同上 | 判定なし | 1人・1艇の一覧の表 | — | — |
| racer-38 | 進入コース別 平均ST | 集計 | 進入コース | RacerOfficialStats.jsx:161・:178 | buildCourseRows（期ごとの平均STを「進入−F−L−欠場」で重み付けした平均。0は重みに入れない） | RPS.c{N}_avg_st・f・l0・l1・k0・k1 | 小数2桁。10走未満は「-」 | 判定なし | 1人・1艇の一覧の表 | — | 公式の期の値からの近似（±0.01以内が99.9%、コメントの主張・未検証） |
| racer-39 | 率の信頼度（出さない／参考／そのまま） | 集計 | 進入コース | RacerOfficialStats.jsx:95-106・:122-126 | buildCourseRows の reliability（racerOfficialPeriodStats.js:126-137） | 進入数 | 「参考」の字・「進入N走」 | 進入10走未満は率を出さない、10〜29は参考、30以上は通常（COURSE_RATE_MIN_ENTRIES=10・FIRM=30。根拠は display-scope.md、未読） | 札・バッジ | — | 他の小標本の線（5・6・20・30・50）とそろっていない |
| racer-40 | 機力指数 +X.X（現行モーターの使用開始以降／過去90日・N走の平均） | 見立て | モーター（乗った選手の実力を引いた残り） | RacerMotorStatusCard.jsx:88-94 | computeMotorPowerIndex（src/utils/motorPowerIndex.js:44）。getMotorPowerIndex（motorQueries2.js:68） | RE（そのモーターの出走）×RR×RE.global_2rate。窓90日を使用開始日で切り詰める。条件: 直近出走の会場・機番。入れ替え前の直近出走なら出さない | 「+12.1」「-4.1」「0.0」（小数1桁、-0.0は0.0） | 乗った選手の全国2連率との差の平均。判定は racer-41 | 文 | 2着以内=100／外=0 から、乗った選手の global_2rate を引いた平均 | tool-38 と同じ関数・同じ式。期間の既定は同じ90日、tool-38 は30日切替と「このレースの直前まで」あり |
| racer-41 | 機力指数の評価文（実力以上／実力相応／実力より低調／走数が少ないため参考値） | 見立て | モーター | RacerMotorStatusCard.jsx:31-64・:93 | powerIndexTone（src/utils/smallSampleRate.js:28）＋toneVerdict | racer-40 の値と走数 | 5段: 小標本は評価語なし。丸めて0.0は「相応」 | 6走未満は「参考値」（SMALL_SAMPLE_THRESHOLD=6）。正なら良い・負なら悪い。閾値の根拠は BOA-549 の議論（未読） | 札・バッジ（色付きの文） | 機力指数の符号・走数 | tool-39 と同じ関数、文言が違う（「モーターは乗る選手の実力以上に走っている」／「機力指数が高い」系） |
| racer-42 | N走目・N節目（モーター鮮度） | 公式 | モーター | RacerMotorStatusCard.jsx:66-81（MotorStatBadgeRow） | getVenueMotorStats（motorQueries3.js:35） | VMS の最新スナップショット（race_count・meet_count）。会場公式サイトの値。戸田・平和島は行無し、浜名湖・宮島は出さない | 「32走目」「5節目」。取得失敗は札で出す | 判定なし | 札・バッジ | — | tool-51 と同じ値。前節か今節かは race_series.end_date で判定（getSeriesOfRace、motorQueries7.js:19） |
| racer-43 | 今節（前節）の展示タイム推移（この選手がこのモーターに乗ってから） | 公式 | モーター×選手 | RacerMotorStatusCard.jsx:103-145（TrendSection） | getRacerCurrentMotorStatus（motorQueries7.js:43）＋exhibitionTimeAxis | ED.exhibition_time。条件: 直近出走の会場・機番、今節の本人の走。同じ日に2走あればレース番号を添える | 小数2桁、縦軸の目盛りは0.2秒刻み。「下ほど速い」と注記 | 判定なし | 推移のグラフ | — | 縦軸の向きが tool-47（上ほど速い）と逆。racer-66 は同じ向き |
| racer-44 | 部品交換・プロペラ交換（直近1件） | 公式 | モーター | RacerMotorStatusCard.jsx:148-158 | getRacerCurrentMotorStatus の latestPartsEvent | ED.propeller_change・parts_changed。今節の本人の走のうち直近1件 | 「🔧 日付：ピストン・リング交換」「：プロペラ交換」 | 判定なし | 文 | — | tool-49 は良否の見立て付きの全履歴 |
| racer-45 | 選手調子（全国勝率）+ 現在の値 | 公式 | 選手 | RacerPerformanceCards.jsx:17-21 | getRacerFormSummary（racerQueries.js:75） | RE 最新1行の win_rate | 小数2桁 | 判定なし | その他（数値カード） | — | racer-11 と同じ値（出所も同じ最新行）。呼び名は「選手調子」 |
| racer-46 | 約90日前との差（↑↓ 0.xx） | 集計 | 選手 | RacerPerformanceCards.jsx:22-42 | getRacerFormSummary の delta | RE 最新行 − 約90日前（cutoff 以前2週間の窓で最新）の win_rate。無ければ「データなし」 | ↑緑・↓赤・→、絶対値2桁 | 正負で色。閾値なし | 札・バッジ | — | tool-69・tool-71 と同じ式。racer-25 の注意書き（「調子」や矢印を付けない）と食い違う |
| racer-47 | 平均ST（公式） | 公式 | 選手 | RacerPerformanceCards.jsx:53-57・:70-74 | getRacerOfficialAvgSt（racerQueries.js:219） | RPS.avg_st（今日の公式の出走表と同じ期）。選手ページは節に紐づかず、期は日付だけで決める | 小数2桁。無ければ「—」 | 判定なし | その他（数値カード） | — | racer-32（期別の表）と同じ列。期の決め方が racer-14 と違う（racer-14 は出走のある最新期、これは日付の期） |
| racer-48 | F率（当サイト集計・2025年12月以降・N走） | 集計 | 選手 | RacerPerformanceCards.jsx:58-67 | computeRacerStStats の flying_rate（scripts/lib/racerStStats.js） | racer_aggregated_stats（venue_code=0）。F の走÷出走（公式の出走回数と同じ数え方） | 小数1桁%。0なら出さない | 判定なし | 文 | — | racer-13・racer-16 と別の F。バッチ（scripts/analysis/aggregate-racer-stats.js）の頻度は未確認 |
| racer-49 | 直近30走の平均ST（F・Lを除く） | 集計 | 選手 | RacerPerformanceCards.jsx:75-81 | computeRacerStStats の avg_st_last_30（racerStStats.js） | racer_aggregated_stats.avg_st_last_30。新しい順30出走の窓、窓内に3走以上で値 | 小数3桁。無ければ「—」 | 判定なし | 文 | — | tool-105（v16 の st_mean30）と同じ呼び名・数え方が2点違う（コード冒頭に明記: 中止・欠場の扱い、前日まで／集計時点）。画面は「同じ考え方」と書く |
| racer-50 | 全国勝率の推移 | 公式 | 選手 | RacerPerformanceCards.jsx:107-133 | getRacerFormTrend（racerQueries.js:35） | RE.win_rate を日付単位に1件へ。窓90日 | 小数2桁、階段線（stepAfter） | 判定なし | 推移のグラフ | — | 当地勝率の線は出さない決め（:104-106）。tool-70 は当地勝率の線も描く |
| racer-51 | 会場別成績: 出走数・1着率・2連率・3連率（3指標を1行） | 集計 | 選手×会場（艇番は問わない） | RacerPerformanceBreakdown.jsx:42-67 | getRacerVenueStats（racerQueries2.js:23） | RE×races×RR。窓730日。条件: 出走5走以上の会場のみ、並びは出走数降順→会場コード | 率は小数1桁%（formatPercent、四捨五入）。行を押すと会場で絞り込む | 判定なし。5走未満は行ごと出さない | 1人・1艇の一覧の表 | — | racer-09 と同じ元の履歴の別集計（こちらは別クエリ）。racer-35〜37 と主語が違う |
| racer-52 | 枠番別成績: 出走数・勝数・1着率・2連率・3連率 | 集計 | 艇番 | RacerPerformanceBreakdown.jsx:69-97 | courseStatsOf（racerPerformanceView.js:115）＋aggregateRacerCrossStats（履歴）。履歴が無いときは racer_aggregated_stats.course_race_counts（dailyCourseStats :91） | 履歴は窓730日、フォールバックは直近365日 | 率は小数1桁%。5走未満は出さない。行を押すと枠で絞り込む | 判定なし | 1人・1艇の一覧の表 | — | 窓が履歴730日とバッチ365日で違う（コードのみ）。見出しの「枠番」は艇番基準で、実進入コースは racer-35〜37 |
| racer-53 | （会場を固定したとき）枠番別成績: 出走数・1着率・2連率・3連率 | 集計 | 艇番（会場内） | RacerPerformanceBreakdown.jsx:146-162 | aggregateRacerCrossStats（services/core.js）。useRacerVcState.js:151-170 | 履歴（窓730日）から、条件: 会場固定 | 小数1桁% | 判定なし | 1人・1艇の一覧の表 | — | racer-52 の会場絞り込み版 |
| racer-54 | （枠番を固定したとき）会場別成績: 出走数・1着率・2連率・3連率 | 集計 | 艇番×会場 | RacerPerformanceBreakdown.jsx:164-181 | aggregateRacerCrossStats | 同上。条件: 枠固定 | 小数1桁% | 判定なし | 1人・1艇の一覧の表 | — | racer-51 の枠絞り込み版 |
| racer-55 | （会場・枠番とも固定）1着率・2連率・3連率（回数/出走） | 集計 | 艇番×会場 | RacerPerformanceCards.jsx:154-180 | aggregateRacerVenueBoatStats（racerVenueBoatStats.js:46） | 履歴の窓730日。条件: 会場・枠番（＋グレード・レース種別）の4軸の絞り込み | 小数1桁%＋「勝回/出走回」の注記 | 判定なし | その他（数値カード） | — | 4軸の絞り込みは racer-51〜64 の全部に効くわけではない（条件別 racer-59〜62 と回収率 racer-63・64 は連動しない） |
| racer-56 | （会場・枠番とも固定）単勝回収率・複勝回収率 | 集計 | 艇番×会場 | RacerPerformanceCards.jsx:181-190 | aggregateRacerVenueBoatStats（addPayouts :95、toReturnRate :16） | RR.payout_win・payout_place_1・payout_place_2。窓730日。払戻÷(件数×100円) | 整数%。走数の下限なし | 判定なし | その他（数値カード） | — | racer-63・64（30走未満は「-」）・tool-82・83（下限なし・金枠あり）と下限・強調の決めが違う |
| racer-57 | （会場・枠番とも固定）平均ST | 集計 | 艇番×会場 | RacerPerformanceCards.jsx:192-196 | aggregateRacerVenueBoatStats（addStExhibition :109。Fは除く） | RST.start_timing。窓730日 | 小数3桁。「N回」 | 判定なし | その他（数値カード） | — | 他の平均ST（racer-32・38・47・49）と別集計。桁も3桁 |
| racer-58 | （会場・枠番とも固定）平均展示タイム | 集計 | 艇番×会場 | RacerPerformanceCards.jsx:197-205 | aggregateRacerVenueBoatStats | ED.exhibition_time。窓730日 | 小数2桁。「N回」 | 判定なし | その他（数値カード） | — | tool-77 は90日平均 |
| racer-59 | レース条件別の成績: 天候（晴／曇り／雨・雪・台風）の出走数・1着率・2連率・3連率 | 集計 | 選手（条件別） | RacerConditionStats.jsx:44-62 | aggregateRacerConditionStats（utils/racerConditionStats.js:109） | 履歴（窓730日）×RC.weather。会場・枠番の絞り込みに連動しない。条件: 天候・風速・波高のどれかが取れた走だけを全体に数える | 小数1桁%＋全体との差 | 5走未満の条件は出さない（RACER_CONDITION_MIN_RUNS=5）。差が正なら緑↑・負なら赤↓ | 1人・1艇の一覧の表 | — | 条件の線（風5m、波何cm）は定数（STRONG_WIND_MS=5。予想モデルと同じ値と注記）。根拠は未確認 |
| racer-60 | 同: 風速（風5m以上／未満） | 集計 | 選手（条件別） | RacerConditionStats.jsx:54-61 | aggregateRacerConditionStats | RC.wind_speed | 同上 | 同上 | 1人・1艇の一覧の表 | — | tool-25〜31（風と1コースの1着率）は会場の傾向。こちらは選手個人 |
| racer-61 | 同: 波高（波ROUGH_WAVE_CM cm以上／未満。江戸川を除く） | 集計 | 選手（条件別） | RacerConditionStats.jsx:54-61 | aggregateRacerConditionStats | RC.wave_height。WAVE_EXCLUDED_VENUE_CODES は江戸川（5cm刻み） | 同上 | 同上 | 1人・1艇の一覧の表 | — | ROUGH_WAVE_CM の値は pure/basicInfoStats.js（行は未確認） |
| racer-62 | 全体との差（↑+X.X／↓−X.X pt） | 集計 | 選手（条件別） | RacerConditionStats.jsx:7-17 | DiffLabel | 条件の率−全体の率（pt、1桁） | 全角マイナス | 差0は「±0.0」。±に閾値なし | 札・バッジ | — | 最良の判定（bestOf）は使わず独自の差分表示 |
| racer-63 | 枠番別回収率（過去180日）単勝回収率 | 集計 | 艇番 | RacerPerformanceBreakdown.jsx:198-240 | getRacerBoatReturnRate（racerQueries3.js:15）＋toReturnRate | RE×RR.payout_win。窓180日。条件: 不成立は除く | 整数%。30走未満の枠は「-」。畳んだ中に出す | 参考値。矢印・色・順位は付けない（走数が少ないとぶれる、との注記） | 1人・1艇の一覧の表 | — | tool-82・racer-56 と下限・強調の決めが違う |
| racer-64 | 枠番別回収率 複勝回収率 | 集計 | 艇番 | RacerPerformanceBreakdown.jsx:233-234 | getRacerBoatReturnRate | RR.payout_place_1・payout_place_2 | 同上 | 同上 | 1人・1艇の一覧の表 | — | tool-83 |
| racer-65 | 決まり手傾向（勝利時）: 決まり手ごとの割合（回/回） | 集計 | 選手（1着の走） | RacerPerformanceStats.jsx:38-90、racerPerformanceView.js:42-61 | displayTechniquesOf（履歴 vcData.tech）。履歴が無いときは getRacerTechniqueProfile（racerQueries.js:128） | 履歴は窓730日（会場・枠番・グレード・種別に連動）、フォールバックは窓90日（連動しない） | 棒＋凡例「逃げ 55%（11回/20回）」 | 判定なし | 構成の棒 | — | tool-79・80（レース出走選手の90日）・tool-05（会場×艇番）と窓・主語が違う。見出しは窓を出し分ける |
| racer-66 | 展示タイムの推移 | 公式 | 選手 | RacerPerformanceTrends.jsx:20-79 | aggregateRacerVenueBoatStats の series。フォールバック getExhibitionTimeTrend（racerQueries3.js:170） | ED.exhibition_time。履歴730日の1走ごと、フォールバックは窓90日の日次平均。375px 幅では直近50走 | 秒・小数2桁。「下ほど速い」。「会場をまたいだ上下は調子の変化とは限らない」と注記 | 判定なし | 推移のグラフ | — | racer-43 と同じ向き、tool-47 と逆 |
| racer-67 | STの推移（本番ST、Fは赤い点） | 公式 | 選手 | RacerPerformanceTrends.jsx:91-156 | aggregateRacerVenueBoatStats の series（seriesPoint :127） | RST.start_timing・is_flying。履歴730日。2走以上のとき | 秒・小数2桁。Fは0の位置に赤点、ツールチップに「F.01」 | 判定なし | 推移のグラフ | — | 他の ST と別の走ごと値。縦軸は0〜0.1刻みで固定 |
| racer-68 | レース一覧: 進入（コース） | 公式 | 進入コース | RecentRunsTableRows.jsx:120（RecentRunsTable.jsx:49） | buildRacerRaceHistoryRows（racerRaceHistoryRows.js:91）の entryCourse | RST.entry_course を先に、無ければ RR.actual_course_N | 数字。無ければ「-」 | 判定なし | 1人・1艇の一覧の表 | — | racer-03・04（前付け）は actual_course のみ。同じ走で表示と母数の出所が違う |
| racer-69 | レース一覧: 枠番 | 公式 | 艇番 | RecentRunsTableRows.jsx:119 | — | RE.boat_number | 数字 | — | 1人・1艇の一覧の表 | — | — |
| racer-70 | レース一覧: ST（順位） | 公式 | 艇番 | RecentRunsTableRows.jsx:121-128 | formatSt、stRank（racerRaceHistoryRows.js） | RST.start_timing。順位はそのレースの6艇の中（Fを除く） | 「.12(4)」。Fは「F.01」 | 1位は強調（is-top）。順位は丸数字でなく (4) | 1人・1艇の一覧の表 | — | 最良の判定は「順位1」だけ（bestOf と別実装） |
| racer-71 | レース一覧: 着順（決まり手・記号） | 公式 | 艇番 | RecentRunsTableRows.jsx:129-143 | finishPositionOf（pure/basicInfoStats.js）、FinishCell | RR.rank1〜6、RST.finish_mark（欠・落・転など）、RR.winning_technique（1着のときだけ） | 数字、記号の走は記号 | 1着は強調 | 1人・1艇の一覧の表 | — | 着欄の記号は racer-06 の「結果」に畳まれる |
| racer-72 | レース一覧: 単勝配当（PCのみ） | 公式 | 艇番 | RecentRunsTableRows.jsx:145 | — | RR.payout_win | 円 | — | 1人・1艇の一覧の表 | — | — |
| racer-73 | レース一覧: グレード・レース種別（見出し行） | 公式 | レース | RecentRunsTableRows.jsx:70-93 | groupRunsByMeet（pure/basicInfoStats.js） | races.race_grade、RC.race_stage・race_title | 「G1」「準優勝戦」 | — | 札・バッジ | — | 絞り込みのグレード・種別（GRADE_LABELS）と同じ値 |
| racer-74 | 選手検索・一覧の件数「N人中M人が条件に一致」 | 集計 | 選手（母集団） | RacerFilterToolbar.jsx:68 | matchesRacerFilters（racerFilterUtils.js:66） | getAllRacersWithGrade（racerQueries.js:360）。racer_profiles 全件＋racer_grade_cache | 整数 | — | 文 | — | /racers の絞り込み: 支部・身長・体重・級別・登録期・出身地（名前検索はヘッダー側） |
| racer-75 | 級別（一覧） | 公式 | 選手 | RacerTable.jsx:55、RacerCompactRow.jsx:22 | getAllRacersWithGrade | racer_grade_cache（key=latest_grades、夜間バッチ update-racer-grade-cache.js）。ADR-0052 | A1等のバッジ。無ければ「-」 | 並べ替えのみ | 札・バッジ | — | racer-01 と元が違う（最新出走の直引き vs 夜間キャッシュ） | <!-- public-ok: 関数名・定数名（Fact・FACT 等）の字の一部で、指標の数ではない -->
| racer-76 | 勝率（一覧） | 公式 | 選手 | RacerTable.jsx:60、RacerCompactRow.jsx:31 | getAllRacersWithGrade（win_rate←racer_grade_cache） | RE の最新行の win_rate を夜間キャッシュ化したもの | 小数2桁。無ければ「-」 | 並べ替えのみ | 1人・1艇の一覧の表 | — | racer-11・45 と同じ種類の値で更新の時刻が違う | <!-- public-ok: 関数名・定数名（Fact・FACT 等）の字の一部で、指標の数ではない -->
| racer-77 | 年齢（一覧） | 集計 | 選手 | RacerTable.jsx:61、RacerCompactRow.jsx:71 | calcAge（racerFilterUtils.js:19。JSTの暦日で比較） | racer_profiles.birth_date | 整数（「N歳」） | 並べ替えのみ | 1人・1艇の一覧の表 | — | racer-22 の変換 | <!-- public-ok: 関数名・定数名（Fact・FACT 等）の字の一部で、指標の数ではない -->
| racer-78 | 支部（一覧） | 公式 | 選手 | RacerTable.jsx:54、RacerCompactRow.jsx:26 | — | racer_profiles.branch | 文字 | 並べ替え・絞り込み | 1人・1艇の一覧の表 | — | racer-19 | <!-- public-ok: 関数名・定数名（Fact・FACT 等）の字の一部で、指標の数ではない -->
| racer-79 | 登録期（一覧） | 公式 | 選手 | RacerTable.jsx:57、RacerCompactRow.jsx:62 | extractPeriodNumber（racerFilterUtils.js:11。新しい順） | racer_profiles.registration_period | 「99期」 | 並べ替え・絞り込み | 1人・1艇の一覧の表 | — | racer-21 | <!-- public-ok: 関数名・定数名（Fact・FACT 等）の字の一部で、指標の数ではない -->
| racer-80 | 出身地（一覧） | 公式 | 選手 | RacerTable.jsx:58、RacerCompactRow.jsx:67 | — | racer_profiles.hometown | 文字 | 並べ替え・絞り込み | 1人・1艇の一覧の表 | — | racer-20 | <!-- public-ok: 関数名・定数名（Fact・FACT 等）の字の一部で、指標の数ではない -->
| racer-81 | 身長（一覧） | 公式 | 選手 | RacerTable.jsx:52、RacerCompactRow.jsx:49-52 | — | racer_profiles.height_cm | 「160cm」 | 範囲で絞り込み | 1人・1艇の一覧の表 | — | racer-23 | <!-- public-ok: 関数名・定数名（Fact・FACT 等）の字の一部で、指標の数ではない -->
| racer-82 | 体重（一覧） | 公式 | 選手 | RacerTable.jsx:53、RacerCompactRow.jsx:55-58 | — | racer_profiles.weight_kg | 「52kg」 | 範囲で絞り込み | 1人・1艇の一覧の表 | — | racer-23 | <!-- public-ok: 関数名・定数名（Fact・FACT 等）の字の一部で、指標の数ではない -->


## B. 分析ツール `/winning-technique?tab=…`（20タブ）

### B-1. 会場の組（出目・決まり手・負け方・逃げ・会場ランキング・会場×グレード・天候）

| ID | 指標名（画面の字） | 種類 | 主語 | 画面（部品:行） | 計算 | データの出所 | 書き方 | 比べ方 | 今の見せ方 | 見立ての材料 | 重なり・食い違い |
|---|---|---|---|---|---|---|---|---|---|---|---|
| tool-01 | 出目分布: 回数（3連単の出現回数） | 集計 | 艇番（1着-2着-3着） | OutcomeDistributionTable.jsx:245 | getOutcomeDistribution（venueQueries.js:212） | outcome_distribution.count_90days（Edge API 優先、失敗時は直クエリ）。条件: 会場1つ（既定は江戸川）。窓90日（scripts/daily/update-outcome-distribution.js） | 整数 | 判定なし | 1人・1艇の一覧の表（1着別に6つの表） | — | 1着の艇番ごとの表に分けて並ぶ |
| tool-02 | 出目分布: 出現率（%） | 集計 | 艇番 | OutcomeDistributionTable.jsx:246-248 | 同上（probability をそのまま表示） | 同上 | 小数2桁% | 上位N件（10/20/50）を出現率降順で並べる。強調なし | 1人・1艇の一覧の表 | — | tool-11〜13（逃げ成功時）と同じ形・別テーブル |
| tool-03 | 出目分布: 平均配当 | 集計 | 艇番 | OutcomeDistributionTable.jsx:249-253 | 同上（avg_payout） | 同上。配当は payout_trio（3連単。列名と中身が逆、コメント） | 「¥1,234」、無ければ「-」 | 判定なし | 1人・1艇の一覧の表 | — | tool-14〜15（会場の平均配当）と別計算 |
| tool-04 | 出目分布: 上位パターンの順位（Top 10/20/50） | 集計 | 艇番（3連単） | OutcomeDistributionTable.jsx:208-259 | TopPatternsTable（出現率の降順で切る） | 同上 | 順位・「1-2-3」 | 出現率の降順 | 1人・1艇の一覧の表 | — | tool-11 の表と部品が複製（NigeOutcomeChart は別ファイルの同形コード） |
| tool-05 | 決まり手: 枠ごとの決まり手の構成（%） | 集計 | 艇番（1着の艇） | WinningTechniqueChart.jsx:214-243（棒）・:300-309（表） | getWinningTechniqueStats（venueQueries.js:242） | winning_technique_stats。窓90日、不成立・中止・決まり手なしを除く（scripts/daily/update-winning-technique-stats.js）。条件: 会場1つ | 100%積み上げの棒。10%以上を表示。表は小数2桁% | 判定なし | 構成の棒＋1人・1艇の一覧の表 | — | tool-09（負け方）と対 |
| tool-06 | 決まり手: 件数（枠ごとの1着の回数） | 集計 | 艇番 | WinningTechniqueChart.jsx:269-271、segmentLabel（:114-135） | winningTechniqueSummary（pure/winningTechniqueSummary.js:16） | 同上（total_races=その枠の1着の数） | 30未満の枠は割合でなく「N回」 | 1着30件未満（SMALL_WIN_COUNT=30）は件数だけ。根拠は docs/knowledge/number-wording.md（未読） | 札・バッジ | — | 6枠の和が会場の母数 |
| tool-07 | 決まり手: 枠ごとの1着率（N号艇 X%） | 集計 | 艇番 | WinningTechniqueChart.jsx:263-274 | winningTechniqueSummary（wins÷総レース） | 同上 | 小数1桁% | 判定なし | 1人・1艇の一覧の表 | — | tool-18（1号艇勝率・別窓・別集計）・tool-16 と重なる |
| tool-08 | 決まり手: 結論の一言（1号艇が逃げで勝つレース N中M＝X%） | 集計 | 艇番（1号艇） | WinningTechniqueChart.jsx:255-262 | winningTechniqueSummary の boat1Nige | 同上 | 文（総数・勝ち・割合・逃げ） | — | 文 | — | tool-16（イン逃げ率）と定義が近い別集計 |
| tool-09 | 負け決まり手: 枠ごとの「負けたときの勝者の決まり手」構成（%） | 集計 | 艇番（負けた艇） | LosingTechniqueChart.jsx:179-210（棒）・:232-258（表） | getLosingTechniqueStats（venueQueries2.js:271）。groupLosingTechniqueRows | losing_technique_stats（窓90日。update-losing-technique-stats.js:109-127）。条件: 会場1つ | 100%積み上げの棒。表は小数2桁% | 判定なし | 構成の棒＋1人・1艇の一覧の表 | — | tool-05 と対。件数の母数（total_losses_90days）は画面に出さない |
| tool-10 | 負け決まり手: 件数 | 集計 | 艇番 | LosingTechniqueChart.jsx:244-251 | 同上 | 同上 | 整数 | 判定なし | 1人・1艇の一覧の表 | — | — |
| tool-11 | 逃げ成功時分布: 回数 | 集計 | 艇番（1着-2着-3着） | NigeOutcomeChart.jsx:246 | getNigeOutcomeDistribution（venueQueries3.js:41） | nige_outcome_distribution.count_90days。条件: 会場1つ、1着の決まり手が「逃げ」のレースだけ（窓90日。update-nige-outcome-distribution.js:50-69） | 整数 | 判定なし | 1人・1艇の一覧の表 | — | OutcomeDistributionTable と同形の複製コード |
| tool-12 | 逃げ成功時分布: 出現率（%） | 集計 | 艇番 | NigeOutcomeChart.jsx:248-250 | 同上 | 同上。分母=その会場で逃げ成功したレース総数 | 小数2桁% | 上位N件を降順で並べる | 1人・1艇の一覧の表 | — | tool-02 と分母が違う（全レース vs 逃げのレース） |
| tool-13 | 逃げ成功時分布: 平均配当 | 集計 | 艇番 | NigeOutcomeChart.jsx:251-255 | 同上 | 同上 | 「¥」 | 判定なし | 1人・1艇の一覧の表 | — | — |
| tool-14 | 固い場（平均配当の小さい会場）: 平均配当 | 集計 | 会場 | VenueRankingChart.jsx:62-65 | tallyVenuePayouts・rankVenuesByPayout（src/utils/venuePayoutStats.js） | getTodaysVenueRanking（venueQueries2.js:22）。RR.payout_trio。条件: 今日の確定済みレースのみ、3レース以上の会場、上位5、5分キャッシュ | 「¥1,234」 | 平均配当の昇順 | 1人・1艇の一覧の表（順位・会場・値・レース数） | — | tool-03・13 と別の平均配当（本日限定） |
| tool-15 | 荒れている場: 平均配当 | 集計 | 会場 | VenueRankingChart.jsx:66-71 | 同上 | 同上 | 「¥」 | 平均配当の降順 | 1人・1艇の一覧の表 | — | — |
| tool-16 | イン逃げ率（本日） | 集計 | 会場（艇番基準） | VenueRankingChart.jsx:72-78 | tallyVenuePayouts（rank1===1 かつ決まり手が逃げ） | 同上 | 小数1桁% | 降順 | 1人・1艇の一覧の表 | — | 艇番基準で「1コースの逃げ」ではない（venueQueries2.js:100 のコメント）。tool-18・tool-25・tool-111 と「イン」の定義がそれぞれ違う |
| tool-17 | 万舟率（本日、3連単1万円以上の割合） | 集計 | 会場 | VenueRankingChart.jsx:79-85 | venuePayoutRates（venuePayoutStats.js、HIGH_PAYOUT_YEN=10000） | 同上 | 小数1桁% | 降順 | 1人・1艇の一覧の表 | — | tool-23（会場×グレードの万舟率）と別窓 |
| tool-18 | 1号艇勝率ランキング（直近90日・全24会場） | 集計 | 会場（艇番基準の1号艇） | VenueRankingChart.jsx:96-105 | getVenueFirstWinRateRanking（venueQueries2.js:215）。aggregateFirstWinRate（scripts/lib/venueFirstWinRate.js） | venues.avg_first_win_rate・…_race_count（日次の保存値、scripts/maintenance/update-venue-stats.js）。条件: 3レース以上 | 小数1桁% | 降順 | 1人・1艇の一覧の表 | — | tool-07（枠ごとの1着率）と窓・母数が似て別集計 |
| tool-19 | 会場ランキングの「レース数」（母数） | 集計 | 会場 | VenueRankingChart.jsx:42 | RankingTable | 同上 | 整数 | 3レース未満の会場は除外（目安、根拠は未確認） | 1人・1艇の一覧の表 | — | 本日限定の指標は母数が小さく、3の線は低い（未検証） |
| tool-20 | 会場×グレード×艇番: 1着率 | 集計 | 艇番×会場×グレード | VenueGradeMatrix.jsx:63-65・:137-170 | formatMetric（VenueGradeMatrix.jsx:57-80） | getVenueGradeBoatStats（venueQueries3.js:165）。venue_grade_boat_stats。窓は 2026-02-04 以降（calculate-venue-grade-stats.js の CLEAN_DATA_SINCE）。条件: 会場1つ、指標1つを選ぶ | 小数1桁%。50件未満は「-」 | MIN_RACE_COUNT=50で切る | 1人・1艇の一覧の表（艇番×グレードのマトリクス） | — | racer-51〜（選手個人）と母集団が違う |
| tool-21 | 会場×グレード×艇番: 2連率 | 集計 | 艇番×会場×グレード | VenueGradeMatrix.jsx:66-68 | formatMetric | 同上（top2÷race_count） | 同上 | 同上 | 1人・1艇の一覧の表 | — | — |
| tool-22 | 会場×グレード×艇番: 3連率 | 集計 | 艇番×会場×グレード | VenueGradeMatrix.jsx:69-71 | formatMetric | 同上 | 同上 | 同上 | 1人・1艇の一覧の表 | — | — |
| tool-23 | 会場×グレード: 万舟率 | 集計 | 会場×グレード（艇番なし） | VenueGradeMatrix.jsx:72-77 | formatMetric（manshu_count÷payout_count） | 同上 | 小数1桁%。payout_count 50件未満は「-」 | 同上 | 1人・1艇の一覧の表 | — | tool-17 と窓が違う |
| tool-24 | 会場×グレード: 平均配当 | 集計 | 会場×グレード | VenueGradeMatrix.jsx:78-81 | formatMetric（payout_trio_sum÷payout_count） | 同上 | 「¥」 | 同上 | 1人・1艇の一覧の表 | — | technique_breakdown 列は取るが画面で未使用（コードのみ確認） |
| tool-25 | 風と1コースの1着率（風向・強さの区分別。向かい風・強／向かい風／弱い・横風／追い風／追い風・強） | 集計 | 進入コース（1コース） | WeatherInEscapeCards.jsx:10-45（DiffBar）・:94-170（PooledCard） | scripts/analysis/analyzeWeatherInEscapeStats.js（バッチ）。画面は静的JSONを読むだけ | public/data/weather-in-escape.json（2020-02-01〜2026-09-30、368,332行）。条件: 会場1つ（既定は桐生）／全24会場まとめ | 小数1桁%、会場平均を縦線 | 会場平均との差が±0.5pt以上で色（diffTone）。バーは30〜75%の固定尺度 | 構成の棒 | 風向（会場ごとの向き）・風速 | 1コース=進入コース基準（analyze-weather-in-escape.js:170 の course===1）。tool-16・18・111 は艇番基準 |
| tool-26 | 会場平均との差（pt） | 見立て | 進入コース（1コース） | WeatherInEscapeCards.jsx:35-37 | diffVsVenue・formatDiff（weatherInEscapeScale.js） | 同上（区分の率−同じ会場の平均） | 「+1.2」「−3.5」「±0.0」 | 0.5pt以上で上下の色 | 札・バッジ | 区分の件数・差 | 判定の閾値0.5は目安（根拠は未確認） |
| tool-27 | 区分の件数（N件）と「参考値」 | 集計 | 進入コース | WeatherInEscapeChart.jsx:36-64、WeatherInEscapeCards.jsx:38-43 | tier（n<1000で参考）、REFERENCE_MIN_N=300 | 同上 | 「N件」。300件未満は出さない、300〜999は「参考値」 | 300未満は非表示、1000未満は参考（SHOW_MIN_N=1000） | 札・バッジ | — | 小標本の線がここだけ300・1000 |
| tool-28 | 強風のときの会場別の変化（ランキング） | 見立て | 会場 | WeatherInEscapeChart.jsx:121-190 | 下がり方の大きい順に並べ替え（追い風・強／向かい風・強を切替） | 同上（区分1000件以上の会場だけ） | 会場平均との差・1着率・件数 | 差の昇順。除いた会場は注記 | 1人・1艇の一覧の表 | 区分ごとの差 | 判定は静的JSONの作成時に実施（ブートストラップ、BOOT_REPS=1000・97.5%区間）。画面は結果を読むだけ |
| tool-29 | 決まり手の変わり方（風区分別の決まり手の構成） | 集計 | 艇番（1着の艇） | WeatherInEscapeCards.jsx:174-224 | TechniqueCard | 同上（techniques） | 構成% | 判定なし（記録のための集計と注記） | 構成の棒 | — | tool-05 と窓・条件（風）が違う |
| tool-30 | 補正後の差（追い風・強／向かい風・強） | 見立て | 進入コース（1コース） | WeatherInEscapeChart.jsx:203-209 | adjustedDiff（バッチの expectedRates。会場×月×R帯×級別で期待値を引く） | 同上 | 「+1.2」 | 判定の閾値は静的JSON側（MIN_STRATUM=30） | 文 | 補正の層（会場・月・レース番号帯・級別） | 画面では補正の有無を足注で説明（footAdjusted） |
| tool-31 | 波高6〜9cmの差 | 見立て | 進入コース（1コース） | WeatherInEscapeChart.jsx:210-216 | wave.w6_9（静的JSON） | 同上 | 「−6.1pt（N件）」 | 判定なし | 文 | — | racer-61（選手の波高別）は別 |

### B-2. モーターの組（モーター調子・モーターランキング）

| ID | 指標名（画面の字） | 種類 | 主語 | 画面（部品:行） | 計算 | データの出所 | 書き方 | 比べ方 | 今の見せ方 | 見立ての材料 | 重なり・食い違い |
|---|---|---|---|---|---|---|---|---|---|---|---|
| tool-32 | 公式2連率（節時点）（棒） | 公式 | モーター（6艇の機） | MotorConditionListRow.jsx:26-32・:108-175 | motorRateView（utils/motorFreshRate.js:47）、computeRateView（pure/motorChartView.js） | RE.motor_2rate（getRaceMotorBreakdown、motorQueries3.js:143）。条件: 本日開催の会場・レース（過去レースもディープリンクで可）。公式が0の艇は世代内の自前値に置換 | 小数1桁%（BOA-474）。公式0の艇は「まだ走っていません」「0%（N走）」「X%※」 | bestOf（max、digits 1）で最良に金枠。自前値は最良にしない | 6艇を比べる表（棒つき） | 自前の値は世代内のそのモーターの2着以内率 | tool-34 と並ぶ。過去レースでは列そのものが公式値 |
| tool-33 | 会場内順位（N位／M基、タイ表記） | 公式 | モーター（会場内の全モーター） | MotorConditionListRow.jsx:33-37・:325-329、motorConditionView.jsx:55-89 | getVenueMotorRanks（motorQueries4.js:100）。competitionRank | VMS.top2_rate の最新スナップショット（過去レースはレース日以前の最新）。出走数0は順位に入れない。戸田・平和島は行なし、浜名湖・宮島は出さない | 「3位／60基」「3位タイ」 | 同じ値は同順位（1,2,2,4） | 6艇を比べる表 | — | 棒は BOATRACE 公式の2連率、順位は会場サイトの2連率で出どころが違う（注記あり）。小数の丸めで0.1ずれることがある |
| tool-34 | 2連率（過去90日／直近1ヶ月）（再計算） | 集計 | モーター | MotorConditionListRow.jsx:39-49・:184-195 | recalcMotorRows（pure/raceMotorBreakdown.js:49）、getMotorPowerIndex の actual_rate2 | RE×RR。当日のレースだけ。窓90日/30日を現行モーターの世代で切り詰め、このレースの直前まで | 小数1桁%。初下ろしは「初」の札 | 判定なし | 6艇を比べる表 | — | tool-32（公式）と並ぶ二本立て。過去レースは再計算せず公式値のみ |
| tool-35 | 3連率（過去90日／直近1ヶ月、または公式） | 集計 | モーター | MotorConditionListRow.jsx:50-62・:197-210 | recalcMotorRows／motorRate3View（motorFreshRate.js:74） | 当日は再計算（actual_rate3）、過去は RE.motor_3rate。2連率を自前にした艇は3連率も自前 | 小数1桁% | 判定なし | 6艇を比べる表 | — | 当日=再計算、過去=公式で意味が違うが列名は期間付きで区別 |
| tool-36 | 前検タイム（＋順位） | 公式 | モーター×選手 | MotorConditionListRow.jsx:63-65・:211-229 | fetchPretestByRacer（motorQueries2.js:38）＋pickLatestPretestByRacer | motor_pretest_stats。節の前検日（レース日−6日〜当日の最新行）。全艇で空の開催は列ごと出さない | 小数2桁＋「N位」 | 判定なし | 6艇を比べる表 | — | tool-64（モーターランキングの前検タイム）と同じ値 |
| tool-37 | 1着率（モーターの通算、会場公式） | 公式 | モーター | MotorConditionListRow.jsx:66-68・:238-247 | computeStatColumns（motorChartView.js）、firstPlaceRates＝first_place_count÷race_count | VMS（過去はレース日以前の最新、当日は最新）。全艇null の列は出さない | 小数1桁%。取得失敗は「取得失敗」 | rankClassFor（bestOf）で最大に金。同値は全部 | 6艇を比べる表 | — | tool-59（ドリルのカード）と同じ値。会場サイトの公開項目が会場ごとに違う（戸田・平和島は無し） |
| tool-38 | 機力指数（一覧） | 見立て | モーター | MotorConditionListRow.jsx:69・:249-263 | getMotorPowerIndex（motorQueries2.js:68）、listPowerIndexOf（pure/motorChartView.js） | 当日は90日/30日窓、このレースの直前まで。過去レースは公式に相当する値が無く「-」だが、新モーターの入れ替え直後は世代内の自前値を出す | 「+12.1」「-4.1」「0.0」 | powerIndexTone: 6走未満は橙の参考値、符号で緑／赤 | 6艇を比べる表 | 選手の全国2連率との差の平均（racer-40） | racer-40 と同じ式 |
| tool-39 | 機力指数の評価（ドリルの文） | 見立て | モーター | MotorConditionDrill.jsx:21-58 | powerIndexTone（smallSampleRate.js:28） | tool-38 の値と走数 | 「— 機力が高い／低い」（文言は analysis.motor.powerIndexGood/Bad、中身は未確認）、小標本は「参考値」 | 同上 | 文 | 機力指数・走数 | racer-41 と同じ関数で文言が別 |
| tool-40 | 優出数（モーター） | 公式 | モーター | MotorConditionListRow.jsx:70-72・:264-274 | computeStatColumns、rankClassFor（max、digits0） | VMS.final_count | 整数。会場全体で値無しなら列ごと畳む。新モーター最初の節は「-」 | 最大に金（同値は全部） | 6艇を比べる表 | — | racer-17 は選手の優出で主語が違う。同じ「優出」の字 |
| tool-41 | 優勝数（モーター） | 公式 | モーター | MotorConditionListRow.jsx:73-75・:275-285 | 同上 | VMS.championship_count | 整数 | 同上 | 6艇を比べる表 | — | racer-31（選手の優勝）と主語が違う |
| tool-42 | 部品交換数のバッジ（今節の本人の交換数） | 集計 | モーター×選手 | MotorConditionListRow.jsx:81-106 | countMeetPartsChanges（utils/motorMeetParts）、loadRowMeetParts（motorConditionLoad.js:95） | 部品履歴（getMotorPartsHistory 窓90日）を節の期間で数える。条件: embedded（レース詳細内）のときだけ | 「N」の札。押すと部品名 | 判定なし | 札・バッジ | — | /winning-technique の素の画面では出ない（embedded 限定、レース詳細は範囲外） |
| tool-43 | 自前の値の印（※）と「N走」「前の節までN走」 | 集計 | モーター | MotorConditionListRow.jsx:135-173 | motorRateView、getRaceMotorFreshness（motorQueries2.js:167） | 現行世代の開始日以降・このレースより前の走。入れ替え90日以内の公式値には「前の節までN走」を添える（FRESH_MOTOR_WINDOW_DAYS=90） | 「30%※」「初めて」など | 公式0かつ2着以内1回以上のときだけ自前値 | 札・バッジ | — | ユーザー決定（2026-10-11、BOA-830）。90日の線の根拠は未確認 |
| tool-44 | 初下ろし（このレースより前に結果の出た走が無い） | 見立て | モーター | MotorConditionListRow.jsx:190-193 | recalcMotorRows の sample_count===0 | 当日のレースだけ判定 | 「初」の札 | — | 札・バッジ | — | — |
| tool-45 | 金枠（このレースで公式2連率が最も高い機） | 見立て | モーター | MotorConditionListRow.jsx:133、MotorConditionDrill.jsx（note） | bestOf（max、digits1） | tool-32 | 金の枠 | 同値は全部、全艇同値なら無し | 札・バッジ | — | tool-37・40・41 の金は別のbestOf（それぞれの列の最大） |
| tool-46 | ドリル: 2連率・3連率の推移（日次） | 公式 | モーター | MotorConditionDrillSections.jsx:43-85 | getMotorConditionTrend（motorQueries5.js:349）、fetchMotorDailySeries（motorQueries.js:351） | RE.motor_2rate・3rate を日付単位に1件へ（先頭決め打ち）。窓90日/30日を世代で切り詰め | 小数1桁%、階段線（stepAfter）。先頭の0は落とす | 判定なし | 推移のグラフ | — | 公式の値は節単位でしか更新されないため階段になる |
| tool-47 | ドリル: 展示タイムの推移（モーター） | 公式 | モーター | MotorConditionDrillSections.jsx:87-125 | getMotorConditionTrend の exhibition_time、exhibitionTimeAxis（chartDomain.js:13） | ED.exhibition_time の日次 | 小数2桁。縦軸は速い（小さい）ほど上（yReversed） | 判定なし | 推移のグラフ | — | racer-43・66・tool-78 は下ほど速い。同じ展示タイムで軸の向きが違う |
| tool-48 | ドリル: 使用履歴（節ごとの選手・級・2連率・着順） | 集計 | モーター×選手 | MotorConditionDrillSections.jsx:127-205 | getMotorUsageHistory（motorQueries2.js:322） | RE×RR。窓90日を世代で切り詰め。節の境は同一選手の出走の間隔2日以内 | 「2連率 X.X%」「1 3 2」。節が2つ以上でグラフ | 判定なし | 推移のグラフ＋1人・1艇の一覧の表 | — | 選手の実力は級バッジで示し、機力指数のような差し引きはしない（コード注） |
| tool-49 | ドリル: 部品交換・プロペラ交換の履歴と評価（交換後に展示タイム改善／悪化／大きな変化なし） | 見立て | モーター | MotorConditionDrillSections.jsx:207-259 | getMotorPartsHistory（motorQueries6.js:23）。interpretation（:62-71） | 交換日の前後 INTERPRETATION_WINDOW_DAYS=3 日の展示タイム平均の差。差0.02秒未満は「大きな変化なし」（NEUTRAL_EXHIBITION_DIFF_SEC=0.02）。窓90日 | 札3種＋部品名 | 0.02秒・3日は目安（根拠は未確認。画面にも「参考値」と注記） | 札・バッジ | 交換前後の展示タイム平均 | racer-44 は評価なしの直近1件 |
| tool-50 | ドリル: 優勝履歴（優勝戦で1着の日付・選手） | 集計 | モーター | MotorConditionDrillSections.jsx:9-41 | getVenueMotorChampionshipHistory（motorQueries3.js:265） | RC.race_stage=優勝戦×RE×RR。現行モーターの世代以降。使用開始日が不明な会場は出さない | 日付と選手名 | 判定なし | 1人・1艇の一覧の表 | — | tool-41（会場公式の優勝数）と出所が違う（自社の優勝戦から逆算）。数が合わないことがある（未検証） |
| tool-51 | ドリル: モーター鮮度（N走目・M節目） | 公式 | モーター | MotorConditionDrill.jsx:60-86 | getVenueMotorStats（motorQueries3.js:35） | VMS.race_count・meet_count | 札 | 判定なし | 札・バッジ | — | racer-42 と同じ値 |
| tool-52 | ドリル: 会場内順位バッジ（N位／M基・2連率X.X%） | 公式 | モーター | MotorConditionDrill.jsx:88-117 | getVenueMotorRanking（motorQueries4.js:30）。metric=top2Rate | VMS.top2_rate。出走数0は順位・母数に入れない。過去レースはレース日以前の最新 | 小数1桁%（会場サイトは切り捨て、一覧は四捨五入で0.1違うことがある、と注記） | 同じ値は同順位 | 札・バッジ | — | tool-33 と同じ値・同じ規則（一覧の6基とそろえてある） |
| tool-53 | ドリル: コース別成績 1着率 | 集計 | 進入コース×モーター | MotorWakuStatsGrid.jsx:59-85・:167 | getMotorWakuStats（motorQueries5.js:179）、tallyByCourse＋courseOfBoat（motorQueries.js:45） | RE×RR×ED。現行モーターの世代以降（過去レースはこのレースの直前まで）。進入コースは RR.actual_course。バックフィル前の全艇null のレースは艇番を暫定コースに使う | 6走未満は「M/N」、以上は小数1桁%。橙で参考値 | SMALL_SAMPLE_THRESHOLD=6 | 1人・1艇の一覧の表（コース1〜6の6行） | — | 進入コースと艇番が混在（過去分）と画面の注記にある |
| tool-54 | ドリル: コース別成績 2連率 | 集計 | 進入コース×モーター | MotorWakuStatsGrid.jsx:88-94・:169 | 同上（isPlaceHit） | 同上 | 同上 | 同上 | 1人・1艇の一覧の表 | — | — |
| tool-55 | ドリル: コース別成績 3連率 | 集計 | 進入コース×モーター | MotorWakuStatsGrid.jsx:95-97 | 同上（isShowHit） | 同上 | 同上 | 同上 | 1人・1艇の一覧の表 | — | — |
| tool-56 | ドリル: コース別 平均展示タイム（スパークライン） | 集計 | 進入コース×モーター | MotorWakuStatsGrid.jsx:98-103、exhibitionSparklineY（chartDomain.js） | getMotorWakuStats（avgExhibitionTime・exhibitionTrend） | 同上 | 小数2桁。速いほど上 | 判定なし | 推移のグラフ（小さな折れ線） | — | racer-58 は選手×会場×艇番の平均展示 |
| tool-57 | ドリル: コース別の走数（N走）と小標本の橙 | 集計 | 進入コース×モーター | MotorWakuStatsGrid.jsx:58-60・:80 | tallyByCourse の raceCount | 同上 | 「N走」 | 6走未満は橙 | 札・バッジ | — | — |
| tool-58 | ドリル: 選手×コース別成績（1着率・2連率・3連率・走数） | 集計 | 選手×進入コース×モーター | MotorRacerWakuDrillDown.jsx:28-72 | getMotorRacerWakuStats（motorQueries5.js:298） | 同じ集計に racer_id を加える。世代内。常に n を出す | 6走未満は「M/N」 | 6走未満は橙。非表示にはしない | 1人・1艇の一覧の表 | — | 母数が小さくなりやすい（コード注） |
| tool-59 | ドリル: 通算成績カード（優出・優勝・1着率） | 公式 | モーター | MotorConditionDrill.jsx:119-155 | venueRecordCards | VMS。firstPlaceCount÷raceCount | 整数／小数1桁% | 判定なし | その他（数値カード） | — | tool-37・40・41 と同じ値 |
| tool-60 | モーターランキング: 順位（2連率の順位） | 公式 | モーター | VenueMotorTable.jsx:55・:103 | sortMotorRows・rankBy・competitionRank（utils/venueMotorRanking.js:55） | getVenueMotorList（motorQueries4.js:266）。VMS 最新スナップショット。条件: 会場1つ、「本日開催」の会場を先に出す。会場サイトの値を出さない会場は前検データの機だけ | 数字（タイは同順位）。値無しは「-」 | 並べ替え列の値で順位。機番で並べるときは2連率の順位 | 1人・1艇の一覧の表 | — | tool-33 と同じ規則（共有の純関数） |
| tool-61 | モーターランキング: 2連率（会場公式サイトまたは公式） | 公式 | モーター | VenueMotorTable.jsx:81-98 | formatMotorRate（venueMotorRanking.js）。bestOf（max、桁指定なし） | VMS.top2_rate／前検データの公式2連率 | 小数2桁まで残す（51.43） | 最大に金（同値は全部） | 1人・1艇の一覧の表（棒つき） | — | 桁指定なしの bestOf。tool-32 は digits 1。表示桁（2桁）と比較桁が同じ前提 |
| tool-62 | モーターランキング: 優出 | 公式 | モーター | VenueMotorTable.jsx:63・:118 | — | VMS.final_count | 整数 | 並べ替えなし | 1人・1艇の一覧の表 | — | tool-40 |
| tool-63 | モーターランキング: 優勝 | 公式 | モーター | VenueMotorTable.jsx:64-72・:119 | — | VMS.championship_count | 整数。並べ替え可 | 降順 | 1人・1艇の一覧の表 | — | tool-41 |
| tool-64 | モーターランキング: 前検タイム | 公式 | モーター | VenueMotorTable.jsx:74・:120 | — | motor_pretest_stats の最新の前検日1日分 | 小数2桁 | 昇順（速いほど上位） | 1人・1艇の一覧の表 | — | tool-36 |
| tool-65 | モーターランキング: 使用者（今節の選手・級・前検の日付） | 公式 | モーター×選手 | VenueMotorTable.jsx:71・:121-130 | makeUserOf（motorQueries4.js） | 前検データ＋出走表 | 選手名・級 | — | 1人・1艇の一覧の表 | — | — |
| tool-66 | モーターランキング: 機番 | 公式 | モーター | VenueMotorTable.jsx:52・:104-116 | — | VMS.motor_number（今節走った直近レースへのリンク） | 数字 | 昇順 | 1人・1艇の一覧の表 | — | tool-32 の機番 |

### B-3. 選手の組（選手調子・調子ランキング・選手別決まり手・枠番別回収率）

| ID | 指標名（画面の字） | 種類 | 主語 | 画面（部品:行） | 計算 | データの出所 | 書き方 | 比べ方 | 今の見せ方 | 見立ての材料 | 重なり・食い違い |
|---|---|---|---|---|---|---|---|---|---|---|---|
| tool-67 | 現在の全国勝率（選手調子） | 公式 | 艇番（選手） | RacerFormChart.jsx:101 | getRaceRacerFormBreakdown（raceQueries.js:161） | RE.win_rate（そのレースの行）。条件: 本日開催の会場・レース | 小数2桁 | 判定なし | 6艇を比べる表 | — | racer-11・45 と同じ種類の値（出走表の窓） |
| tool-68 | 約90日前の全国勝率 | 公式 | 艇番（選手） | RacerFormChart.jsx:102-107 | 同上（cutoff以前2週間の窓で最新） | RE.win_rate | 小数2桁。無ければ「データなし」 | 判定なし | 6艇を比べる表 | — | racer-46 の式と同じ |
| tool-69 | 勝率の差（↑↓） | 集計 | 艇番（選手） | RacerFormChart.jsx:71-88 | delta＝現在−90日前。bestOf（max） | 上2つ | ↑緑・↓赤・→。差は2桁 | 最大かつ正の艇に金枠（delta>0 の条件つき） | 6艇を比べる表 | — | racer-46・tool-71 と同じ式 |
| tool-70 | 選手のドリル: 全国勝率・当地勝率の推移 | 公式 | 選手 | RacerFormChart.jsx:150-186 | getRacerFormTrend（racerQueries.js:35） | RE.win_rate・local_win_rate の日次。窓90日 | 小数2桁、階段線 | 判定なし | 推移のグラフ | — | 当地勝率の線を描く。racer-50 は当地の線を描かない決め（食い違い） |
| tool-71 | 本日の急上昇／急下降ランキング（勝率の差） | 集計 | 選手 | RacerFormRankingChart.jsx:80-86 | getTodaysRacerFormRanking（racerQueries3.js:237）。buildFormRanking | RE.win_rate（今日の全レースの選手）と約90日前。上位10 | 現在・90日前・差（↑↓）、小数2桁 | 差の降順／昇順。強調なし | 1人・1艇の一覧の表（2つの表） | — | 差が小さくても必ず上位10を出す（閾値なし） |
| tool-72 | 展示ST（今日、公式の表記 F.01 等） | 公式 | 艇番（選手） | StPredictabilityChart.jsx:86-89 | formatExhibitionSt（utils/formatters.js:225） | ED.start_timing・start_flag | 「.12」「F.01」「L.xx」。未計測は「未計測」 | 判定なし | 6艇を比べる表 | — | — |
| tool-73 | 平均ズレ（|本番ST−展示ST|の過去90日平均） | 集計 | 艇番（選手） | StPredictabilityChart.jsx:92-98・:225-231 | stDeviation（utils/stDeviation.js）。RPC get_race_st_predictability（029） | RST×ED。窓90日、このレースより前の走。両方ある走だけ。Fは除く | 小数3桁 | bestOf（min、digits3）で最小に金枠 | 6艇を比べる表 | 安定=ズレが小さい | 「展示STが本番の参考になるか」の見立て用の材料 |
| tool-74 | ズレのサンプル数 | 集計 | 艇番（選手） | StPredictabilityChart.jsx:99 | — | 同上 | 整数 | 下限なし | 6艇を比べる表 | — | 平均ズレの母数。下限の線が無い |
| tool-75 | ドリル: ズレの推移（日次平均） | 集計 | 選手 | StPredictabilityChart.jsx:101-130 | getStDeviationTrend（racerQueries3.js:87） | RST×ED。窓90日の日次平均 | 小数3桁 | 判定なし | 推移のグラフ | — | — |
| tool-76 | 今日の展示タイム | 公式 | 艇番（選手） | ExhibitionTimeTrendChart.jsx:81-87 | getRaceExhibitionTimeBreakdown（raceQueries2.js:117） | ED.exhibition_time | 小数2桁。未計測は「未計測」 | 判定なし | 6艇を比べる表 | — | tool-106 と同じ値（出走表データの展示タイム） |
| tool-77 | 平均展示タイム（過去90日） | 集計 | 艇番（選手） | ExhibitionTimeTrendChart.jsx:88-96 | RPC get_race_exhibition_trend（029）／aggregateExhibitionTrendOnClient | ED.exhibition_time。窓90日、このレースより前、本人の走 | 小数2桁 | bestOf（min、digits2）で最小に金枠 | 6艇を比べる表 | — | 会場を問わない平均。racer-66 は会場をまたぐ上下に注意と書く |
| tool-78 | ドリル: 展示タイムの推移（日次平均） | 集計 | 選手 | ExhibitionTimeTrendChart.jsx:140-170 | getExhibitionTimeTrend（racerQueries3.js:170） | ED。窓90日 | 小数2桁。縦軸は素の向き（下ほど速い） | 判定なし | 推移のグラフ | — | tool-47 と軸の向きが逆 |
| tool-79 | 選手別決まり手: 勝ち数（過去90日） | 集計 | 選手（1着の走） | RacerTechniqueProfileChart.jsx:324 | getRaceTechniqueProfileBreakdown（raceQueries3.js:292）。RPC get_race_technique_profile | RE×RR.winning_technique。窓90日 | 整数 | 判定なし | 6艇を比べる表 | — | racer-65 は窓730日 |
| tool-80 | 選手別決まり手: 構成（決まり手 N%） | 集計 | 選手 | RacerTechniqueProfileChart.jsx:253-330 | 同上 | 同上 | 棒（%）と表（整数%） | 判定なし | 構成の棒＋6艇を比べる表 | — | 勝ち数が少ない選手の構成が極端になる。下限は未確認 |
| tool-81 | 枠番別回収率: 同じ艇番の出走数（過去180日） | 集計 | 艇番×選手 | RacerBoatReturnRateChartTable.jsx:16 | getRaceRacerBoatReturnRate（raceQueries3.js:212） | RE×RR。窓180日、このレースより前、同じ艇番に絞る | 整数 | 判定なし | 6艇を比べる表 | — | 母数の下限なし |
| tool-82 | 単勝回収率（同じ艇番、過去180日） | 集計 | 艇番×選手 | RacerBoatReturnRateChartTable.jsx:17-22、RacerBoatReturnRateChartLogic.js:7-14 | toReturnRate（払戻÷(件数×100)） | RR.payout_win | 整数%。無ければ「データなし」 | bestOf（max、digits0、値が0なら強調なし）で金。100%以上は緑 | 6艇を比べる表 | — | racer-63 は同じ式で30走未満は「-」・強調なし・「目安にしない」。同じ画面系で決めが正反対 |
| tool-83 | 複勝回収率（同じ艇番、過去180日） | 集計 | 艇番×選手 | RacerBoatReturnRateChartTable.jsx:23-25 | toReturnRate | RR.payout_place_1・payout_place_2 | 整数% | 強調なし | 6艇を比べる表 | — | racer-64 |

### B-4. スタートの組（トップスタート・展示1位）と、レースの組（超展開・出走表・イン崩れ）

| ID | 指標名（画面の字） | 種類 | 主語 | 画面（部品:行） | 計算 | データの出所 | 書き方 | 比べ方 | 今の見せ方 | 見立ての材料 | 重なり・食い違い |
|---|---|---|---|---|---|---|---|---|---|---|---|
| tool-84 | トップスタート: 参加数 | 集計 | 艇番 | TopStartChart.jsx:157-158 | getTopStartStats（venueQueries2.js:246） | top_start_stats.race_count。窓90日（update-top-start-stats.js:41）。条件: 会場1つ。Fも参加に数える | 整数 | 判定なし | 1人・1艇の一覧の表 | — | tool-88 と同形 |
| tool-85 | トップスタート: 回数 | 集計 | 艇番 | TopStartChart.jsx:159 | 同上（Fを除いた最速ST、同着は除外） | top_start_stats.top_start_count | 整数 | 判定なし | 1人・1艇の一覧の表 | — | 同着を除くため分母の参加数と食い違う（コメント） |
| tool-86 | トップスタート率 | 集計 | 艇番 | TopStartChart.jsx:160、棒:235 | 同上 | top_start_rate（回数÷参加数×100） | 小数2桁% | 判定なし | 構成の棒＋1人・1艇の一覧の表 | — | 分母に同着・F・STなしが入る |
| tool-87 | トップスタート時の1着率 | 集計 | 艇番 | TopStartChart.jsx:161-163 | 同上 | win_rate_when_top_start | 小数2桁% | 判定なし | 構成の棒＋1人・1艇の一覧の表 | — | 母数（回数）が小さい枠の下限が無い |
| tool-88 | 展示タイム1位: 参加数 | 集計 | 艇番 | ExhibitionTimeTopChart.jsx:214 | getExhibitionTimeTopStats（venueQueries3.js:136） | exhibition_time_top_stats。窓90日（update-exhibition-time-top-stats.js:41）。ST なし・展示なしの行は除く | 整数 | 判定なし | 1人・1艇の一覧の表 | — | — |
| tool-89 | 展示タイム1位: 回数 | 集計 | 艇番 | ExhibitionTimeTopChart.jsx:215 | 同上（同タイムは除外） | fastest_count | 整数 | 判定なし | 1人・1艇の一覧の表 | — | — |
| tool-90 | 展示1位率 | 集計 | 艇番 | ExhibitionTimeTopChart.jsx:216-217 | 同上 | fastest_rate | 小数2桁% | 判定なし | 構成の棒＋1人・1艇の一覧の表 | — | tool-86 と同形 |
| tool-91 | 展示1位時の1着率 | 集計 | 艇番 | ExhibitionTimeTopChart.jsx:218-220 | 同上 | win_rate_when_fastest | 小数2桁% | 判定なし | 構成の棒＋1人・1艇の一覧の表 | — | tool-87 |
| tool-92 | 超展開: N号艇 勝/出走（直近365日） | 集計 | 艇番（選手の枠別実績） | AttackDefenseTable.jsx:101-116 | toWakuRacerStats（utils/racerStats.js:17）の wakuRaceCounts | predictions.feature_contributions.racerStats（model_id=standard の最新）。元は racer_aggregated_stats.course_race_counts（窓365日、BOA-824）。キーは枠番（実進入コースでない） | 「勝/出走」 | 判定なし | 6艇を比べる表 | 予想モデルの保存値 | racer-52（枠番別、窓730日・履歴）と同じ主語・窓が違う |
| tool-93 | 超展開: 逃げ（1号艇、回数/出走） | 集計 | 艇番（1号艇） | AttackDefenseTable.jsx:119-139、TECHNIQUE_ROWS（attackDefenseCells.js:29） | getCellValue（utils/attackDefenseCells.js:149）。attackDistribution×勝ち数 | 同上。勝ち2未満は全国平均の%を淡色、2〜4は参考（※） | 「回数/出走」。全国平均は% | 勝ち数で3段階（2未満・2〜4・5以上） | 6艇を比べる表 | 決まり手分布（全期間）×直近365日の勝ち数 | 分布は全期間、分母は365日（コード注） |
| tool-94 | 超展開: 差し（1号艇=守り／他=攻め） | 集計 | 艇番 | AttackDefenseTable.jsx:119-139 | getCellValue | 同上。守りは負け数が分母、defenseDistribution | 同上 | 同上 | 6艇を比べる表 | 同上 | 1号艇だけ守りの行 |
| tool-95 | 超展開: まくり | 集計 | 艇番 | 同上 | 同上 | 同上 | 同上 | 同上 | 6艇を比べる表 | 同上 | — |
| tool-96 | 超展開: まくり差し | 集計 | 艇番 | 同上 | 同上 | 同上 | 同上 | 同上 | 6艇を比べる表 | 同上 | — |
| tool-97 | 超展開: その他（抜き・恵まれ） | 集計 | 艇番 | 同上（composite ["nuki","megumare"]） | 同上 | 同上 | 同上 | 同上 | 6艇を比べる表 | 同上 | — |
| tool-98 | 出走表: 級 | 公式 | 艇番（選手） | RaceCardDataTable.jsx:152 | getRaceEntriesDetail（raceQueries3.js:74） | RE.grade（そのレース）。条件: 本日開催の会場・レース | 文字 | 判定なし | 6艇を比べる表 | — | racer-01（最新出走）と同じ出所 |
| tool-99 | 出走表: 年齢 | 公式 | 艇番（選手） | RaceCardDataTable.jsx:153 | 同上 | RE.age | 数字 | 判定なし | 6艇を比べる表 | — | racer-77（一覧の年齢）は生年月日からの計算で別の出所 |
| tool-100 | 出走表: 全国勝率 | 公式 | 艇番（選手） | RaceCardDataTable.jsx:154-170 | rankClass（RaceCardDataTable.jsx:56） | RE.win_rate | 小数2桁 | 上位3位まで順位の色（rcd-rank-1〜3）。全艇同値なら色なし。bestOf ではない独自実装 | 6艇を比べる表 | — | racer-11・45・tool-67 と同じ種類。最良の判定が bestOf と別実装（上位3位） |
| tool-101 | 出走表: 全国2連率 | 公式 | 艇番（選手） | RaceCardDataTable.jsx:171-179 | rankClass | RE.global_2rate | 小数1桁% | 上位3位の色 | 6艇を比べる表 | — | racer-12 |
| tool-102 | 出走表: 当地勝率 | 公式 | 艇番（選手） | RaceCardDataTable.jsx:180-188 | rankClass | RE.local_win_rate | 小数2桁 | 上位3位の色 | 6艇を比べる表 | — | racer-50 は当地を線に出さない |
| tool-103 | 出走表: モーター2連率 | 公式 | 艇番（モーター） | RaceCardDataTable.jsx:189-197 | rankClass | RE.motor_2rate | 小数1桁% | 上位3位の色 | 6艇を比べる表 | — | tool-32 は同じ列を棒＋最良で出す |
| tool-104 | 出走表: 平均ST（公式） | 公式 | 艇番（選手） | RaceCardDataTable.jsx:198-208 | getRaceOfficialAvgSt（raceQueries2.js:247） | RPS.avg_st。期は節の初日（race_series）で決める | 小数2桁 | 小さい方が上位3位の色（min） | 6艇を比べる表 | — | racer-47 とは期の決め方が違う（こちらは節の初日、racer-47 は今日の日付） |
| tool-105 | 出走表: 平均ST（直近30走） | 集計 | 艇番（選手） | RaceCardDataTable.jsx:209-217 | getRaceSt30（services/analogyService.js:169） | v16 の API の today.items.st_mean30（前日までの30出走、F・Lを除く、3走以上）。保存が無いレースは空 | 小数3桁 | 小さい方が上位3位の色 | 6艇を比べる表 | 予想サービス（v16）の特徴量 | racer-49 と呼び名が同じで数え方が2点違う |
| tool-106 | 出走表: 展示タイム | 公式 | 艇番 | RaceCardDataTable.jsx:218-226 | rankClass | ED.exhibition_time | 小数2桁 | 小さい方が上位3位の色 | 6艇を比べる表 | — | tool-76 |
| tool-107 | 出走表: 展示ST | 公式 | 艇番 | RaceCardDataTable.jsx:228-232 | formatExhibitionSt | ED.start_timing・start_flag | 「.12」「F.01」 | 色なし | 6艇を比べる表 | — | tool-72 |
| tool-108 | 出走表: 枠番別勝率（勝/出走（%）） | 集計 | 艇番（選手） | RaceCardDataTable.jsx:233-238 | getRaceRacerStats（raceQueries2.js:217）の wakuRaceCounts | 予想の保存値（直近365日） | 「3/12（25%）」 | 色なし | 6艇を比べる表 | — | tool-92・racer-52 と同じ主語 |
| tool-109 | 順位の色（出走表の上位3位） | 見立て | 艇番 | RaceCardDataTable.jsx:56-71 | rankClass | 各列の値 | 色（1〜3位） | 全艇同値は色なし | 札・バッジ | — | 他タブの金枠（最良のみ）と違い、上位3位まで色付け |
| tool-110 | イン崩れ指数の実績: 警戒時のイン崩れ率（高）／標準／堅い | 見立て | レース（1号艇が1着を逃す） | VolatilityAccuracySection.jsx:20-58（LevelBar）・:110-150 | levelOf（calculate-unified-volatility-accuracy.js:29）。volatilityByLevel（scripts/lib/accuracyCacheStats.js:94） | accuracy_cache.unified_volatility_accuracy（getUnifiedVolatilityAccuracy、predictionQueries4.js:13）。unified モデルの実測の volatilityPercentile（fallback除外）、結果が確定したレース | 小数1桁%＋基準線 | percentile≥0.7 警戒／≤0.3 堅い／それ以外 標準。0.7・0.3の根拠は未確認 | 構成の棒 | 予想モデルの volatilityPercentile | tool-115〜は新指標との切替（IN_CAUTION_PUBLIC=false の今は旧指標が出る） |
| tool-111 | イン崩れの基準率（全体） | 集計 | レース（艇番基準、rank1!==1） | VolatilityAccuracySection.jsx:115-150 | calculate-unified-volatility-accuracy.js:82-85 | 同上 | 小数1桁% | 基準線 | 構成の棒 | — | 「イン崩れ」は艇番基準（1号艇が1着でない）で1コースではない |
| tool-112 | 件数（レース数）と lift（基準との差pt） | 集計 | レース | VolatilityAccuracySection.jsx:140-148 | volatilityByLevel | 同上 | 整数、差1桁 | 基準線との差 | 文 | — | — |
| tool-113 | グレード別（高警戒時の率・基準・件数） | 集計 | レース×グレード | VolatilityAccuracySection.jsx:62-100 | volatilityByGrade（accuracyCacheStats.js:111） | 同上。5件未満のグレードは出さない | 小数1桁% | 5件未満は非表示 | 1人・1艇の一覧の表（折りたたみ） | — | — |
| tool-114 | 会場別（高警戒時の率・基準・件数） | 集計 | レース×会場 | VolatilityAccuracySection.jsx:152-190 | calculate-unified-volatility-accuracy.js:54-78 | 同上。isReliable＝高警戒が5件以上 | 小数1桁%。信頼できない行は薄く | 5件未満は薄色（isReliable） | 1人・1艇の一覧の表（折りたたみ） | — | — |
| tool-115 | イン崩れ注意度（堅め／標準／崩れやすい）の段ごとの非1着率 | 見立て | レース（艇番基準） | InCautionAccuracyChart.jsx:28-72 | inCautionAccuracyView（utils/inCautionAccuracy.js:17-33） | accuracy_cache.in_caution_accuracy（getInCautionAccuracy、predictionQueries4.js:37）。夜の in_caution_bands.py。条件: 「公開後」「公開前の検証」切替。期間は公開前が 2025-06-01〜2026-10-10。いまは機能フラグ off で出ない | 小数1桁%＋基準線＋ぶれ幅 | 段は 勝率差の帯で pct<35 低・<55 中・他高（thresholds）。30件未満の段は率を出さず件数のみ（MIN_RATE_N=30）。100件未満のセルは出さない、100〜299は「件数少なめ」（2026-10-13 ユーザー決定） | 構成の棒＋札・バッジ | 勝率差（1号艇と他艇）の帯・ラウンド | tool-110 の新旧置換え。旧は percentile、新は帯。定義が別 |
| tool-116 | 段の件数の割合（share） | 集計 | レース | InCautionAccuracyChart.jsx:45-70 | inCautionAccuracyView | 同上 | % | — | 文 | — | — |
| tool-117 | 基準の非1着率（全体） | 集計 | レース | InCautionAccuracyChart.jsx:124-137 | inCautionAccuracyView の base | 同上 | 小数1桁% | 基準線 | 構成の棒 | — | tool-111 の新版 |
| tool-118 | ぶれ幅（Wilson 区間 lo〜hi） | 見立て | レース | InCautionAccuracyChart.jsx:50-58（ica-zone-band） | wilsonInterval（utils/wilson.js） | 段の件数・非1着数 | 帯で描く | 30件未満は出さない | 構成の棒 | 二項の信頼区間 | 旧タブにはぶれ幅が無い |
| tool-119 | 件数少なめの注記・「件数N未満」 | 集計 | レース | InCautionAccuracyChart.jsx:60-72・:144-155 | IN_CAUTION_CONFIG（constants/inCautionConfig.js） | 設定 | 文 | lowSampleN=300・minCellN=100 | 文 | — | 小標本の線がここも別の値 |

## C. 同じ指標の別計算の重なり

1. 全国勝率（出走表の窓）: racer-11（最新出走の行）・racer-45（選手調子）・racer-50（推移）・tool-67（レースの行）・tool-100（出走表）・racer-76（一覧、夜間キャッシュ）。出所はすべて RE.win_rate だが、取る行と更新の時刻が違う。公式の期別（racer-14・25）は窓が別（出走表は直近6か月、期別は半期の確定後）。
2. 平均ST（8通り）: racer-32（期別の表）・racer-38（コース別）・racer-47（今日の期の公式、カード）・racer-49（直近30走）・racer-57（履歴の平均、フィルタ連動）・racer-67（走ごと）・tool-104（公式、節の初日の期）・tool-105（v16 の30走）。桁は2桁・2桁・2桁・3桁・3桁・2桁・2桁・3桁。racer-49 と tool-105 は同じ「直近30走」で数え方が2点違う（scripts/lib/racerStStats.js 冒頭のコメントに明記: 中止・欠場の扱い、前日までか集計時点か。差は中央値0.0003・最大0.0103とコードコメントに書いてあるが、再計算はしていない）。
3. F: racer-13（出走表 f_count）・racer-16（期別のコース別Fの和）・racer-48（F率）・racer-67（走ごとのF印）。件数・率・走ごとで別の計算。
4. 1着率・2連率・3連率: 進入コース（racer-08・35〜37、公式3期）／会場（racer-09・51）／艇番（racer-52・53・54・55）／条件（racer-59〜62）／モーター×進入コース（tool-53〜58）／会場×グレード×艇番（tool-20〜22）。2連率と2連対率の呼び名が混在。丸めは racer-08・35〜37 が切り捨て、racer-51〜55 は四捨五入（toFixed）。
5. 回収率（単勝・複勝）: racer-56（730日・下限なし）・racer-63・64（180日・30走未満は「-」・強調なし）・tool-81〜83（180日・下限なし・金枠・100%以上は緑）。式は同じ（toReturnRate）。
6. 決まり手の構成: racer-65（選手、730日または90日）・tool-79・80（出走選手、90日）・tool-05（会場×艇番）・tool-09（負け方）・tool-11〜13（逃げ後の2・3着）・tool-29（風区分別）・tool-93〜97（選手の全期間の分布×365日の勝ち数）。窓は 90日／730日／全期間／2020〜2026 でばらばら。
7. 展示タイム: racer-43・racer-66・tool-77・tool-78（本人）／tool-47・tool-56（モーター）／racer-58（フィルタ平均）／tool-76・106（今日）／tool-88〜91（展示1位）。縦軸の向きが racer-43・66・tool-78 は「下ほど速い」、tool-47 は「上ほど速い」。
8. 機力指数: racer-40・41 と tool-38・39。同じ関数（getMotorPowerIndex）・同じ式。期間は racer-40 が90日固定でこのレースの直前までの切り詰めなし、tool-38 は30日切替とこのレースの直前まで。評価文の言い回しが別。
9. モーターの2連率: tool-32（公式の節時点）・tool-34（再計算）・tool-33・52・60（会場サイトの2連率の順位）・tool-61（会場サイトの値）・racer-42・tool-51（鮮度）。6艇の表では二本立て。
10. 「イン」の定義（5つ）: tool-16 イン逃げ率（rank1===1 かつ逃げ、艇番）・tool-18 1号艇勝率（rank1===1、艇番）・tool-25 1コース1着率（course===1、進入コース）・tool-110・111・115 イン崩れ（rank1!==1、艇番）・tool-08 1号艇の逃げ件数（艇番）。
11. 級: racer-01（最新出走）・racer-33（期で決まった級）・racer-75（夜間キャッシュ）・tool-98（レースの出走表）・tool-48（使用履歴の級バッジ）。
12. 前付け・進入: racer-03・04（actual_course のみ）・racer-68（entry_course を先に）・racer-08（枠=コースの仮定）・racer-35〜37（公式の進入コース）・tool-53（過去は艇番を暫定コース）。
13. 範囲外の重なり（未読）: データ出走表（src/components/race/DataRaceTable.jsx 等のレース詳細）は tool-98〜108 と同じ指標を持つはず。RecentRunsTable（racer-68〜73）はレース詳細の「直近10走」と共用。getNigeSimulation（venueQueries3.js:14、逃げたときの2着コース分布）は分析ツールには出ていない（用途は未確認）。

## D. 見つけた食い違い（コードと文書・画面同士）

1. 同じ選手ページの中で方針が割れている。公式期別の節（RacerOfficialStats.jsx:15-17）は「推移に『調子』や上下の矢印を付けない」と決めているのに、成績・調子の節は「選手調子（全国勝率）」に↑↓の矢印を付ける（RacerPerformanceCards.jsx:22-42、racer-45・46）。
2. 当地勝率の線: racer-50（RacerPerformanceCards.jsx:104-106）は「当地勝率の線は出さない（会場が切り替わり0.00を0として描く）」と決めているが、tool-70（RacerFormChart.jsx:177-182）は同じデータで当地勝率の線を描いている。
3. 回収率の決め: racer-63・64 は「30走未満は『-』、順位や好不調の目安にしない」。tool-82・83 は走数の下限が無く、最良に金枠・100%以上を緑にする。racer-56（会場×枠固定のカード）も下限なし。
4. 展示タイムの縦軸の向き: racer-43・66・tool-78 は「下ほど速い」、tool-47（モーターのドリル）は上ほど速い（yReversed。コメントに「素の向きだと逆に読まれる」とある）。同じ展示タイムで2種類の向き。
5. 前付けの母数と画面の進入: racer-02〜04 は actual_course（Kファイル、当日は未記入）で数えるが、レース一覧の進入（racer-68）は entry_course（本番STの進入）を先に使う。同じ走でも、画面の進入と前付けの判定の元が違う。
6. 古いコメント: racerVenueBoatStats.js:38-39・RacerPerformanceStats.jsx:221-225 は「実際の進入コースは取得できない（BOA-257）ため枠番基準」と書くが、同じファイル群の履歴は entryCourse を持ち（racerRaceHistoryRows.js:91）、前付け・コース別（racer-02・35〜37）は進入コースを使っている。「枠番別成績」は艇番基準で今も正しいが、理由の説明が古い。
7. racer-08（今日の枠のコース成績）は艇番を進入コースとして引く（racerTodayContext.js 冒頭に「枠どおりでないレースは1.6〜26.8%」と明記）。タイトルは「N コース」で、主語が艇番から進入コースへ化ける。
8. 平均ST（直近30走）: racer-49 の画面文は「龍神ソナー・思考アシストと同じ考え方」（RacerPerformanceCards.jsx:80）と書くが、racerStStats.js の冒頭は数え方が2点違うと認めている。同じ呼び名で2つの値（tool-105 は v16 の値）。
9. 公式の期の決め方が3通り: racer-14（出走のある最新期）・racer-47（日付から officialPeriodOf）・tool-104（節の初日から）。racerQueries.js:213-215 に「節の途中で期が替わる数日だけ1期ずれることがある」とある。
10. 丸め: 公式の期別・コース別・当地（racer-08・25〜37）は切り捨て、会場別・枠番別・条件別（racer-51〜55・59）は四捨五入（toFixed）。同じ選手ページで同じ種類の率の丸めが2通り。
11. 小標本の線がばらばら: 5（会場別・条件別）、6（機力指数・モーターのコース別）、10/30（進入コース別）、20（イン屋）、30（当地・決まり手の枠・回収率・注意度の段）、50（会場×グレード）、100/300（注意度のセル）、300/1000（風）。根拠を文書で確かめられたのは一部だけ（未確認）。
12. 最良の判定の実装が2系統: bestOf（src/pure/bestOf.js、同値は全部・桁を表示に合わせる）と、RaceCardDataTable の rankClass（上位3位）、RecentRunsTable の ST 1位（順位1のみ）。tool-61 の bestOf は桁指定なし、tool-32 は digits 1。
13. 用語の呼び名: 「2連率」と「2連対率」、「枠番」と「号艇」と「艇番」、「コース」と「進入」が画面ごとに混在（racer-08・09・12・15・26・36 など）。
14. 重複コード: NigeOutcomeChart.jsx と OutcomeDistributionTable.jsx は同形の複製（会場リスト VENUES も WinningTechniqueChart・LosingTechniqueChart・VenueGradeMatrix で個別に持つ。venues 定数 STADIUM_NAMES は別にある）。指標の部品化の前に同じ形が複数ある。
