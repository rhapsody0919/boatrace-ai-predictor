// 「?」の一番上の意味の段（indicator-parts/plan.md §14、オーナー 2026-11-30）。
// 「?」のキー（termHints.*）→ 意味の辞書（locales の termMeanings.*、{ title, text }）の語。
// 同じ語の「?」はどの画面でも同じ意味の文を引く（画面ごとに書き分けない）。文の土台は思考アシストの GLOSSARY
// （src/data/thinkingAssistCopy.js）。語を足すときは hints-rule-proposal.md §5 の表の順に、意味40字まで
export const TERM_MEANING_OF = Object.freeze({
  // 基本情報の事故率の目印の凡例（定義は公式の級別審査の事故率。配点・読み方は termHints の段）
  accidentLegend: "accidentRate",
  // 直前情報タブの行（周回展示・チルト・体重・部品交換。公式の定義は boatrace.jp の用語辞典、周回展示は会場が公開する値）
  oriLap: "oriLap",
  meetOriLap: "oriLap",
  oriHalfLap: "oriHalfLap",
  meetOriHalfLap: "oriHalfLap",
  oriTurn: "oriTurn",
  meetOriTurn: "oriTurn",
  oriStraight: "oriStraight",
  meetOriStraight: "oriStraight",
  tilt: "tilt",
  adjustmentWeight: "adjustmentWeight",
  todayWeight: "todayWeight",
  partsChanged: "partsChanged",
  // レース詳細の会場傾向（この会場の枠番別傾向。決まり手は boatrace.jp 用語辞典 07/y_043。展示最速→1着は展示タイムの意味）
  venueTendencyBase: "waku",
  venueTendencyTechnique: "technique",
  venueTendencyLosing: "technique",
  venueTendencyTopStart: "topStart",
  venueTendencyExhibitionTop: "exhibition",
  // 選手ページ（期別成績・機力指数・この選手がこのモーターで出走してからの展示タイム。期は boatrace.jp 用語辞典 07/y_048、機力は辞典に無く「足」01/y_003 に寄せた）
  racerPeriodSection: "periodRecord",
  motorPowerIndex: "kiryoku",
  // モーターのドリルダウンの鮮度と会場内順位（会場公式サイトの値。期間は「?」の頭、M2 2026-12-11）。順位の「?」は意味と期間だけ
  motorFreshness: "motorFreshness",
  motorDrillVenueRank: "motorVenueRank",
  motorDrillFirstPlaceRate: "motorVenueFirstPlaceRate",
  motorDrillFirstPlaceRateNoTrend: "motorVenueFirstPlaceRate",
  racerMotorMeetChart: "exhibition",
  avgSt: "avgSt",
  avgStOfficialPeriod: "avgSt",
  avgSt30: "avgSt",
  // 出走表の基本情報の行（indicator-parts/inventory/hints-1.md §5。公式の定義は boatrace.jp の用語辞典で確かめた）
  winRate: "winRate",
  // 決まり手（レース詳細の決まり手型の行・選手ページの決まり手傾向）とモーターの世代の推移の展示タイムの差。世代の推移の率の「?」は2連率と3連率で共有、
  // モーター表の公式2連率の「?」は verify-motor-first-rate-period.js が文を完全一致で見ているので付けない
  technique: "technique",
  racerTechniqueProfile: "technique",
  motorGenTrendExhibitionDiff2: "exhibition",
  localWinRate: "localWinRate",
  localWinRateDiff: "localWinRate",
  twoRate: "twoRate",
  // データ出走表の公式の3行（窓と「走数は載らない」を読み方に足した版。M2 タブの外、取りまとめ 12/12）
  winRateOfficial: "winRate",
  twoRateOfficial: "twoRate",
  localWinRateOfficial: "localWinRate",
  form: "form",
  st: "st",
  exhibition: "exhibition",
  exSt: "exSt",
  motor: "motor",
  // モーターの世代の推移の率（2連率・3連率で鍵を分けた。1着率は公式の出走表に無い当サイトの値なので付けない）
  motorGenTrendRate2: "motor",
  motorGenTrendRate3: "motor3",
  // 出走表の残りの行と「公式」の札（inventory/hints-2.md・hints-3.md。枠番勝率の中身は1着率）
  basicInfoOfficial: "basicInfoOfficial",
  // 期別の箱の「出走表の値（全国）」の見出し（窓と「出走数は載らない」。M2、取りまとめ 12/13）
  basicInfoNowValues: "winRate",
  courseRate: "courseRate",
  exhibitionCourse: "exhibitionCourse",
  expectedCourseWinRate: "expectedCourseWinRate",
  returnRate: "returnRate",
  // 枠別情報の逃がし率（2号艇の選手）。カードの注（分母・偶然のぶれ）を「?」へ畳んだ（オーナー 2026-12-09「hover先に移す」）
  nigashi: "nigashi",
  // 思考アシストの切り替えの注記（意味の段だけの「?」。思考アシストは当サイトの画面の名前で、文はよくある質問の a2 と同じ問いの並び）
  thinkingAssist: "thinkingAssist",
  prevResult: "prevResult",
  // レース詳細の見出しのグレードの札（意味の段だけの「?」。グレードは boatrace.jp 用語辞典 08/y_057）
  raceGrade: "raceGrade",
  // 直前情報タブ「この枠からの進入コース」と枠別情報タブ「1コースが逃げたとき」（boatrace.jp 用語辞典 12/y_105・22/y_196）
  entryCourseDistribution: "entryCourse",
  nigeSimulation: "nige",
  // オッズ一覧タブの凡例と拡連複の案内（意味の段だけの「?」。拡連複は boatrace.jp の舟券の種類の説明どおり）
  oddsPopularity: "oddsPopularity",
  oddsWide: "wide",
  // 3連単の列の下の「合成」（列の3着の組を全部買ったときのオッズ。比べる相手は同じ列の2単、M2 オッズ 12/12）
  oddsComposite: "compositeOdds",
  // ST タブ（ST考察の見出し・級別の行・安定率・抜出・出遅率。F・L は boatrace.jp 用語辞典 28/y_238・19/y_175）
  stConsideration: "stTiming",
  flyingCount: "gradeFl",
  stStable: "stStable",
  stBreakout: "stBreakout",
  stLate: "stLate",
  // 今節タブの見出し・注記の語（意味の段だけの「?」。得点率は boatrace.jp 用語辞典 38/y_287、準優勝戦 12/y_112。勝負駆けは公式に無い通称）
  meetScoreRate: "scoreRate",
  meetOnTheBubble: "onTheBubble",
  meetRounds: "meetRounds",
  // 龍神ソナーの部品の見出しの語（オーナー承認 12/10 の型: 意味 → 集計期間 → 読み方。見本 pc-tabs/sonar-hint-type）
  sonarWindWave: "sonarWindWave",
  sonarSimilar: "sonarSimilar",
  sonarOtherBoats: "sonarOtherBoats",
  sonarLikeItems: "sonarLikeItems",
  sonarFlow: "sonarFlow",
  sonarTrifecta: "sonarTrifecta",
  sonarEntry: "sonarEntry",
  sonarSlitShape: "sonarSlitShape",
  sonarSlitHint: "sonarSlitHint",
  sonarAgree: "sonarAgree",
});
