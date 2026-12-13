/**
 * 思考アシスト（BOA-430、/race/:raceId/assist）の文言。ja 専用なので t() を通さずここにまとめる
 * （plan「i18n」。morningDigestCopy.js と同じ方式）。画面に直書きせず必ずここから読む。
 * 名前は「思考アシスト」（2026-10-08 ユーザー決定、spec D-39）。
 *
 * 使わない語: 「似たレース」「いつも」「競艇」「鉄板」「大本線」（spec 位置づけ・N-7、受け入れ E2E の禁止語）
 */

// 着順の言葉（龍神ソナーの aiPredictionTab.analogy.targets と同じ）
const TARGET_LABEL = Object.freeze({ 1: "1着", 2: "2着以内", 3: "3着以内" });

export const ASSIST_COPY = Object.freeze({
  title: "思考アシスト",
  // 検索結果の説明文（SEO 点検 F4）。会場は読み込み前は出さない
  metaDescription: ({ date, venue, raceNo }) => {
    const [y, m, d] = date.split("-").map(Number);
    const race = `${venue ?? ""}${raceNo}R`;
    return `${y}年${m}月${d}日 ${race}を、条件・軸・展開・機力の順に確かめる思考アシスト。公式のデータと過去レースの傾向を並べ、自分で予想を組み立てます。`;
  },
  disclaimer:
    "過去レースの傾向と公式のデータを並べています。結果を保証するものではありません。舟券の購入は20歳以上・自己責任で。",
  loading: "読み込み中…",
  fetchFailed: "表示できませんでした。時間をおいて開き直してください",
  // 一部の取得の失敗（FR-11、screens「取得の失敗」）。その部分に出し、ほかは描く
  partFailed: (part) =>
    `${part}は表示できませんでした。時間をおいて開き直してください`,
  partExhibition: "展示",
  partRates: "フライング（F）の数",
  partOdds: "オッズ",
  partSimilar: "類似レース",
  raceNotFound: "このレースは表示できるデータがありません",
  backToRaces: "レース一覧へ戻る",
  retry: "もう一度読み込む",

  // ヘッダー（screens S-1 A）
  deadline: (time) => `締切 ${time}`,
  gradeIppan: "一般",
  stageGroup: "時点",
  stagePre: "展示前",
  stagePost: "展示後",
  weatherAfterExhibition: "風・波・天候は展示の後に出る",
  observedAt: (time) => `${time}観測`,
  oddsAt: (time) => `オッズ ${time}時点`,
  // 画面のオッズは DB の取り込み（締切の60分前から）を読む。「発売後」と書くと発売中のレースで事実と違う（2026-10-08 ユーザー決定）。
  // 朝の会場（三国・鳴門・徳山・芦屋・唐津）の1〜3Rは、締切60分前にまだ発売していない日があり、遅いと締切30分前ごろに出る
  // （2026-10-03〜11-02 の scrape_slots。締切10時以降は 4,462/4,464 が60分前に取れた）。公式の発売開始の時刻・前日発売は
  // 公式の一次情報で確かめられなかったので書かない（BOA-1180、official-data-spec・wording-editor）
  oddsNone:
    "オッズは締切の約1時間前から出る（朝の早いレースは遅れることがある）",
  sonarLink: "もっと詳しく見る（龍神ソナー）",

  // 堅い？荒れる？（FW-22、D-21・D-37）
  roughTitle: "このレースは堅い？荒れる？",
  roughButton: "堅い？荒れる？の材料",
  roughB1: "1号艇の1着",
  roughManshu: "万舟",
  roughBase: (pct) => `全国${pct}%`,
  roughBaseTick: "全国",
  roughFew: "件数少なめ",
  // D-37: 少ないのは同じラウンドの件数。全ラウンドへ広げた後の件数とは分ける（BOA-893）
  roughRoundFallback: (round) =>
    `${round}だけでは30件未満のため、全ラウンドの値（矢印なし）`,
  // 優勝戦・準優勝戦に絞った値のときは、数えた範囲が分かるようラウンドを添える（D-37）
  roughCount: (n, round) =>
    `${round ? `${round} ` : ""}${n.toLocaleString("ja-JP")}件 ›`,
  // BOA-822（FR-4）: 1着と万舟で数えた範囲が違うので、行ごとに範囲の名前と件数を書く
  roughScopeInCaution: (n, round) =>
    `勝率差が同じくらい${round ? `の${round}` : ""} ${n.toLocaleString("ja-JP")}件`,
  roughManshuScope: "万舟の範囲",
  // 材料のシートと軸レンズ: 1着だけ集め方が違う（#1604 ファン評価1周目 P1・P2）
  roughInCautionScopeNote: (n, round) =>
    `1号艇の1着の1本目は、勝率差（1号艇と、他の艇で一番高い全国勝率の差）が同じくらいの全国の過去レース${round ? `（${round}だけ）` : ""} ${n.toLocaleString("ja-JP")}件。万舟と、下の「集めたレース」の表は、級の並び・類似レースで集めている`,
  // 準優・優勝戦の矢印は全レースの割合との比べ（AI予想タブの inCaution.noteJunyu と同じ趣旨。#1604 ファン評価2周目 P2）
  roughRoundBaseNote: (round) =>
    `${round}は、勝率差が違っても割合があまり変わらない。点線（全国）は全レースの割合なので、全国との差には${round}の1号艇がもともと強いことも含む`,
  whyToggleCount: "返還のあったレースの含め方",
  whyHeaderInCaution: (n, round) =>
    `上の枠の1号艇の1着は、勝率差が同じくらいの全国のレース${round ? `（${round}だけ）` : ""} ${n.toLocaleString("ja-JP")}件で集めた。ここは級の並びで集めた`,
  roughScopeClass: (n, round) =>
    `級の並びが同じ${round ?? ""} ${n.toLocaleString("ja-JP")}件`,
  roughFlip: (b1, p) =>
    `1号艇の1着 ${b1}% は、イン崩れ注意度 ${p}%（1着を逃した割合）の裏返し`,
  roughOpen: "材料を見る ›",
  roughSheetLead: "全国の全レースと比べる",
  baseLegend: "太い点線＝全国の全レース",
  baseInline: (p) => `（全国 ${p}%）`,
  baseLegendRef: (venue) =>
    `太い点線＝全国の全レース、細い点線＝${venue}の全レース（参考）`,
  venueAll: (venue, b1, manshu) =>
    `${venue}の全レース: 1号艇の1着 ${b1}%・万舟 ${manshu}%`,
  baseMore: (base, diff, k, n, lo, hi) =>
    `全国の全レース ${base}%より ${diff >= 0 ? "+" : ""}${diff}ポイント（${k}/${n}、ぶれ幅${lo}〜${hi}%）`,
  withoutRound: (pct, n) => `予選も含めると ${pct}%（${n}件）`,
  similarLabel: (n, all) =>
    all ? `類似レース${n}件（条件が合う全件）` : `今日に近い類似レース${n}件`,
  // 主語を付ける（何が出走表の時点か。PR4 の UI/UX デザイナーのレビュー P2-7）
  similarRacecardStage:
    "類似レースは出走表の時点の値で集めた（展示後の値はまだ無い）",
  roughNoPick: "どちらに見るかは自分で決める",

  // 集めたレースは2通り（D-26・D-32）。「数える」は使わない。レースを絞る話は「集める」、割合の作り方は「出す」
  // （龍神ソナーと同じ決め方、2026-10-08 ユーザー決定、spec D-41）
  scopeToggle: "集めたレースは2通り",
  scopeHead: ["そろえた条件", "全国・級の並びが同じ", "類似レース"],
  scopeRefund: ["返還のあったレース", "除く", "含む"],
  scopeCount: "件数",
  scopeGrade: "グレード（G1以上）",
  scopeNotes: [
    "ラウンドは優勝戦・準優勝戦の日だけそろえる。グレード（G1以上）は G1・SG の日に類似レースだけそろえる",
    "類似レースは条件が多いぶん少なく、ぶれ幅が広い",
  ],

  // 級の並びの絵（D-31）。「固定」は舟券の「1着固定」と読まれるので使わない（2026-10-08 ユーザー決定）
  // 札は2行で組む（[1行目, 2行目]。読み上げ・検索では間に空白か「・」が入る）
  classFixed: (boat) => [`${boat}号艇`, "枠も級も同じ"],
  classRest: ["級の艇数だけ同じ", "どの枠かは問わない"],
  classAria: (boat, cls, counts) =>
    `${boat}号艇は枠も級（${cls}）も同じ、ほかの5艇は${counts}で級の艇数だけ同じ、どの枠かは問わない`,
  // 呼び名の近くに今日の値で例と注記を出す（名前は変えない。2026-10-08 ユーザー決定）
  // label は集めた範囲の呼び名（深掘りで会場に絞った艇は「{会場}・級の並びが同じ」。ファン評価 PR4 1周目 指摘3）
  classNote: (boat, cls, counts, label = "全国・級の並びが同じ") =>
    `${label}: ${boat}号艇は ${cls}、ほかの5艇は ${counts}（どの枠にいたかは問わない）`,
  scopeRowRest: (counts) => `2〜6号艇の級（${counts}、どの枠かは問わない）`,

  // レンズ（FR-4）
  lensList: "見方",
  lenses: Object.freeze({
    axis: { label: "軸", q: "1号艇は逃げる？", sub: "誰が1着候補か" },
    flow: { label: "展開", q: "スタートでどこが出る？", sub: "誰が攻めるか" },
    power: { label: "機力", q: "足が良いのは？", sub: "モーターと展示" },
    // 流しの相手（2026-10-12 ユーザー承認 v4、spec D-46）。軸（1着）とは別の問いなので別のレンズ
    place: {
      label: "相手",
      q: "2着・3着に残るのは？",
      sub: "流しの相手を選ぶ",
    },
    bet: {
      label: "買い目",
      q: "オッズに見合う？",
      sub: "組んだ買い目を確かめる",
    },
  }),
  // 説明の種類の案内（screens「説明の種類」）
  hint: "艇・数字をタップ→詳しく ／ ? 用語 ／ 傾向 › 過去",
  hintClose: "この案内を閉じる",

  // レースの図（FR-3）
  figure: (lens) => `レースの図（${lens}）`,
  good: "良い",
  noRecord: "記録なし",
  bestHidden: "（6艇で一番）",
  compareAria: (label, value) => `${label} ${value}、6艇で比べる`,
  backToFigure: "図を戻す",
  backTo: (label) => `${label}に戻す`,
  // 展開レンズの展示後の点: 見えている値は平均ST、押すと展示ST の6艇比較（spec D-47 (1)）
  compareExhStAria: (value, exhLabel) =>
    `平均ST ${value}、${exhLabel}を6艇で比べる`,
  absent: "欠場",
  absentRemoved: (boats, k) =>
    `${boats.join("・")}号艇の欠場で${k}点を外しました`,
  cancelled: "このレースは中止です",
  // 連複（着順を問わない券種。BOA-990 ②）の段は「1艇目・2艇目・3艇目」（承認モック 画面2）
  candidateAria: (boat, pos, ordered = true) =>
    ordered
      ? `${boat}号艇を${pos}着の候補に`
      : `${boat}号艇を${pos}艇目の候補に`,
  candidateLabel: (pos, ordered = true) =>
    ordered ? `${pos}着` : `${pos}艇目`,
  // マークシートの使う段の見出しの2行目（連複だけ。承認モックの「（順不同）」。括弧を外して 375px のマスの 44px を保つ）
  unorderedMark: "順不同",
  // 図の右端の「+」。押すとその行に1着・2着・3着の候補のボタンを出す（BOA-801 7、spec D-43）
  markAria: (boat, positions) =>
    positions.length
      ? `${boat}号艇: ${positions.join("・")}着の候補。候補を選ぶ`
      : `${boat}号艇: 候補に入っていない。候補を選ぶ`,

  // 買い目（FR-7・FR-8）
  betRegion: "買い目",
  betEmpty: "1着・2着・3着の候補を入れると出る",
  // 券種（BOA-990、承認モック docs/design/assist-bet-types/mock/）。用語は「券種」、連単の組は「-」
  betTypeGroup: "券種",
  betTypeLabels: Object.freeze({
    trifecta: "3連単",
    trio: "3連複",
    exacta: "2連単",
    quinella: "2連複",
    wide: "拡連複",
  }),
  betEmptyFor: (legs, ordered = true) =>
    ordered
      ? legs === 2
        ? "1着・2着の候補を入れると出る"
        : "1着・2着・3着の候補を入れると出る"
      : legs === 2
        ? "1艇目・2艇目の候補を入れると出る"
        : "1艇目・2艇目・3艇目の候補を入れると出る",
  compareHeading: "券種で比べる（同じ候補）",
  colBetType: "券種",
  colBetPoints: "点数",
  colComposite: "合成オッズ",
  pointsCell: (n) => `${n}点`,
  // 拡連複は合成オッズを出さない（承認モック 画面1の注記。BOA-990 ③）
  compareNote:
    "行を押すとその券種に切り替わる。拡連複は複数の組が同時に当たることがあるので、合成オッズを出さない（下の表で組ごとに見る）",
  legUnused: (type, ordered = true) =>
    ordered
      ? `${type}は1着・2着の組。3着の段は使わない（入れた候補は残る）`
      : `${type}は2艇の組。3段目は使わない（入れた候補は残る。3連の券種に戻すと使う）`,
  boxButton: "選んだ艇でボックス",
  boxUndo: "元に戻す",
  boxNote:
    "「選んだ艇でボックス」は、どこかの段に入れた艇を使う段すべてにそろえる。押した直後に「元に戻す」が出る",
  popularityNote: (type, n) => `人気は${type}のオッズの順（${n}通りの中で）`,
  // 拡連複（BOA-990 ③、承認モック 画面2）。オッズは幅、払戻・トリガミ・人気は下限
  popularityNoteWide: (n) => `人気は拡連複のオッズの下限の順（${n}通りの中で）`,
  oddsRange: (lo, hi) => `${lo}〜${hi}`,
  colPayoutLow: "払戻（下限）",
  wideCalcNote:
    "拡連複のオッズは公式の下限〜上限。払戻とトリガミは下限で、その組だけ当たったときの値で計算",
  wideMultiNote:
    "拡連複は3着以内の2艇の組なので、同じレースで最大3組が当たることがある（そのときの払戻は組ごとの和）",
  wideSimulLine: (min, max) =>
    `2組以上が同時に当たると下限で ${
      min === max
        ? `${min.toLocaleString("ja-JP")}円`
        : `${min.toLocaleString("ja-JP")}〜${max.toLocaleString("ja-JP")}円`
    }（組の和）`,
  // 固定フッターの2行目（拡連複は合成オッズの代わりに）
  wideFoot: "合成オッズは出さない（組ごとに見る）",
  composite: (v) => `合成 ${v}`,
  compositeNote: "合成オッズは丸める前の理論値",
  openSheet: "マークシートを開く",
  sheetTitle: "マークシート",
  close: "閉じる",
  budget: "予算",
  allocation: "配分",
  modeEqualPayout: "均等払戻",
  modeEqual: "均等",
  minimum: (points, yen) =>
    `${points}点には最低${yen.toLocaleString("ja-JP")}円`,
  colTicket: "組",
  colOdds: "オッズ",
  colPopularity: "人気",
  colStake: "金額",
  colPayout: "払戻",
  popularity: (n) => `${n}番`,
  oddsTimes: (v) => `${v}倍`,
  // 類似レースでよく出た3連単の表の上の1行（BOA-808 P3）。オッズの時刻が無ければ「今日の値」とだけ書く。
  // 終わったレースは「今日」と書かない（配分の注記 oddsCautionFinished と同じく確定オッズではないと書く）
  // 締切時オッズ（公式）を使っているときは時刻を書かない（BOA-990）
  simTopNote: (n, time, finished = false, final = false) =>
    `件数は類似レース${n.toLocaleString("ja-JP")}件のうち。${
      final
        ? "オッズ・人気はこのレースの公式の締切時オッズ"
        : finished
          ? `オッズ・人気はこのレースの${time ? `${time}時点` : "取り込んだ最後の値"}で、確定オッズではない`
          : `オッズ・人気は今日${time ? `の${time}時点` : "の値"}`
    }`,
  trigami: "トリガミ",
  trigamiLine: "合成オッズが1.0未満。どれが当たっても予算を下回る",
  // 拡連複は表のオッズの「〜」（下限〜上限）と読み違えないよう、組ごとの幅を「から」と「当たる組による」で書く
  // （BOA-990 ③ ファン評価1周目 P2-1）。倍率は下限の払戻から
  totalLine: (total, remainder, lo, hi, wide = false) =>
    `合計 ${total.toLocaleString("ja-JP")}円・残り${remainder.toLocaleString("ja-JP")}円・${
      wide
        ? lo === hi
          ? // 1点だけ・どの組も同じ倍率のときは1つの値（ファン評価2周目 P2-1）
            `1組だけ当たったときの倍率 ${lo}倍`
          : `1組だけ当たったときの倍率 ${lo}倍から${hi}倍（当たる組による）`
        : `当たったときの倍率 ${lo}〜${hi}倍`
    }`,
  // オッズの無い組は組番も出す（BOA-990 ファン評価2周目 P2-1）
  missingOdds: (n, tickets = [], wide = false) =>
    `オッズの無い${n}点${tickets.length ? `（${tickets.join("・")}）` : ""}は${wide ? "配分" : "配分と合成"}に入れていない`,
  // 点数のうちオッズのある点数（オッズの無い組があるときだけ）
  pointsPriced: (points, priced) =>
    priced < points ? `${points}点（オッズあり${priced}点）` : `${points}点`,
  // 図の「1着人気」の見出し。締切前は3連単の合成（BOA-990、2026-10-28 オーナー決定 案 c）。
  // 公式の単勝人気とは別の値だと分かるように書く
  boardBetTitle: "1着になる組のオッズ（3連単の合成。公式の単勝人気とは別）",
  // 締切後は公式の単勝の締切時オッズ（2026-10-28 オーナー決定）
  boardBetTitleWin: "1着のオッズ（公式の単勝の締切時オッズ）",
  // 図の1着人気で、オッズの無い組を除いて合成した艇
  boardMissingFirst: (boats) =>
    `${boats.join("・")}号艇の1着人気は、オッズの無い組を除いた合成`,
  // 均等払戻で切り捨てた余りを足したとき（spec FR-8・D-43）
  toppedNote: "余りは払戻の少ない組に足した",
  // 承認モック（BOA-990 画面1・2）の「オッズは 15:42 の値。締切まで変わる」
  oddsCaution: (time) => `オッズは${time}の値。締切まで変わる`,
  // 終わったレース（振り返り）。取り込んだ最後のオッズで、確定オッズではない（ファン評価 1周目 指摘13）
  oddsCautionFinished: (time) =>
    `このレースは終わっています。オッズは${time}時点で、確定オッズではない`,
  // 締切の後に公式の締切時オッズ（race_odds_final）が取れた券種（BOA-990）
  oddsFinal: "オッズは公式の締切時オッズ。返還があると配当は変わる",
  oddsFinalFailed:
    "締切時オッズを取れなかったので、取り込んだ最後の値で出している",
  // ほかの券種のオッズはあるのに、選んだ券種だけ無いとき（取得の欠け・古いレース）
  oddsTypeMissing: (type) => `${type}のオッズは取れていない`,
  oddsAtFinal: "オッズ 公式の締切時オッズ",

  // ---- レンズの要約（FR-4、screens「レンズごとの図 C」D 要約）と図の印 ----
  // 「数える」「集計」「算出」「対象」は使わない（D-41・D-42）。艇数には単位「艇」
  factNames: Object.freeze({
    nat_win: "全国勝率",
    loc_win: "当地勝率",
    recent_win30: "直近30走の1着率",
    motor_2: "モーター2連率",
    boat_2: "ボート2連率",
    st_mean30: "平均ST（直近30走）",
    exh_time: "展示タイム",
    series_score: "今節の平均着順点",
  }),
  factWords: Object.freeze({
    high: "高い",
    low: "低い",
    early: "早い",
    late: "遅い",
    fast: "速い",
    slow: "遅い",
  }),
  // 図の「良い方の札」「項目名 6艇中◯位」（名前の期間は札では省く。読み上げ・要約は factNames）。同じ値の艇は from〜to、
  // of は値のある艇の数（欠場で5艇。G1 束11、オーナー承認 2026-12-02）
  factMark: (name, r) => `${name.replace("（直近30走）", "")} ${r.of < (r.racing ?? 6) ? "記録のある" : ""}${r.of}艇中${r.from === r.to ? r.from : `${r.from}〜${r.to}`}位`,
  factsHeading: (boat) => `差がつく材料（${boat}号艇）`,
  // 札の題（「項目名 6艇中◯位」。間は全角の空き）の順位。同じ値の艇は from〜to、一番下は良い悪いの語を添える（G1 束10a、オーナー承認 2026-12-02）。
  // of は値のある艇の数（欠場で5艇になる）
  factRank: (r, bad) => `${r.of < (r.racing ?? 6) ? "記録のある" : ""}${r.of}艇中${r.from === r.to ? r.from : `${r.from}〜${r.to}`}位${bad && r.to === r.of && r.of > 1 ? `（一番${bad}）` : ""}`,
  // 件数を添える（どれだけのレースから出した割合か。BOA-808 の3）。選手本人の成績に読まれないよう、条件（このときの着順）を頭に置く。p は小数1桁
  factValue: (p, n, base, target = 1) => `このときの${TARGET_LABEL[target]} ${n.toLocaleString("ja-JP")}件中 ${p}%（全体 ${base}%）`,
  // 率と全体の差（ポイント。公開している値どうしの差で、丸めた率からは引かない）
  factDiff: (pt) => `差 ${pt >= 0.05 ? "+" : pt <= -0.05 ? "−" : ""}${Math.abs(pt).toFixed(1)}ポイント`,
  // 全貌動画（sns-video-studio の scene6）が使う旧の札の文。画面の札は factValue
  factHit: (word, p, n, base, target = 1) => `▲6艇で一番${word}とき ${TARGET_LABEL[target]} ${p}%・${n.toLocaleString("ja-JP")}件（全体 ${base}%）`,
  factNoToday: "今日の値なし",
  // 差の大きさ（v16 の judgeGap の level）。札では「詳しく ›」に替え、押した先のセオリーカード（TC-F）の判定に出す
  factLevel: Object.freeze({
    large: "差が大きい", some: "差がある",
    small: "差は小さい",
    unclear: "件数が少なく差ははっきりしない",
  }),
  // 札の理由（level が unclear の札だけ。件数は入れない短い版。言い分けは analogyFacts.judgeLabelKey の3通り）
  factReason: Object.freeze({ unclearFew: "件数が少なく差ははっきりしない", unclearTiny: "差はほとんど無い", unclear: "ぶれが大きく差ははっきりしない" }),
  factFinalOff: (round) => `${round}の日は使わない`,
  factsNotCause: "過去の割合で、原因とは限らない",
  // 深掘りの残りの材料を畳んだ見出し（2026-10-09 ユーザー決定 A）
  factsAll: (boat) => `全部の材料（${boat}号艇）`,
  // 軸の要約の入口1行（2026-10-11 ユーザー決定 案D）。押すと深掘りが開く
  factsEntry: (boat, n, target = 1) =>
    `${boat}号艇の差がつく材料 ${n}項目${target === 1 ? "" : `（${TARGET_LABEL[target]}）`}`,
  // 2行目は「項目名 6艇中◯位」の塊を「・」でつなぐ（塊の中では折り返さない）。残りは「ほか{n}項目」。
  // 順位は同じ値の艇なら from〜to、of は値のある艇の数（欠場で5艇。G1 束10b、オーナー承認 2026-12-02）
  factsEntryRank: (r) => `${r.of < (r.racing ?? 6) ? "記録のある" : ""}${r.of}艇中${r.from === r.to ? r.from : `${r.from}〜${r.to}`}位`,
  factsEntryRest: (rest) => `ほか${rest}項目`,
  factsEntryNone: (boat) => `${boat}号艇の全部の材料（今日は一番上・一番下の項目なし）`,
  scopeVenue: (venue) => `${venue}・級の並びが同じ`,
  scopeChip: (label, n) => `${label} ${n.toLocaleString("ja-JP")}件`,
  // 同じ呼び名で件数が違う札に、違う理由を短く添える（BOA-809、2026-10-10 ユーザー決定）
  scopeChipWhy: (label, n, why) =>
    `${label} ${n.toLocaleString("ja-JP")}件・${why}`,
  scopeWhy: Object.freeze({
    hint: "平均STがそろったレース",
    entry: "進入が分かったレース",
  }),
  axisHeading: (boat, target = 1) =>
    target === 1
      ? `${boat}号艇が1着になったのは`
      : `${boat}号艇が${TARGET_LABEL[target]}に来たのは`,
  // 軸・買い目の着順の切り替え（BOA-831、spec D-44）。言葉は龍神ソナーと同じ
  targets: TARGET_LABEL,
  // 買い目だけの切り替え（軸は1着だけ、2着以内・3着以内は相手レンズ。spec D-46）
  targetGroup: "何着までで見るか",
  // 相手レンズの「{X}号艇を軸にしたときの2着」（BOA-845、spec D-48、承認モック v3）
  followHeading: (boat) => `${boat}号艇を軸にしたときの2着`,
  followAxisLabel: "軸（1着）",
  followAxisGroup: "軸にする艇",
  followAxisBtn: "軸",
  followConcl: (x, y, p) => [`${x}号艇が1着なら、2着は`, `${y}号艇 ${p}%`],
  followNoThird:
    "3着は軸の艇でほとんど変わらないので出さない。3着以内は図の ○ を見る",
  followLegendAxis: (x) => `${x}号艇が1着のときの2着`,
  // 印（BOA-845、2026-10-12 ユーザー回答「推奨通り」）は ↑↓ でなく符号つきの差（オーナー 2026-11-30、G1 束5d）。書き方は venueTrend と同じ
  followDiff: (d) => `${d > 0 ? "+" : ""}${d}ポイント`,
  // 2文に分け「定義 → 条件」の順（wording-editor の指摘: 1文に3つの要点を詰めると初心者が読めない）
  followMarkNote: (x) =>
    `ポイントの差＝${x}号艇が1着のときの2着率から、その艇が1着でなかったレースでの2着率（${x}号艇を除いて割り直し）を引いた値（+は多い、-は少ない）。件数300件以上で、5ポイント以上かつぶれの範囲を超えるときだけ出す`,
  followSonar: "着順の流れを見る（龍神ソナー）",
  followSonarSub: (x) => `1着に${x}号艇を選んだ状態で開く`,
  followAuto: (x) => `1着の候補に合わせた（${x}号艇）`,
  followNone: (x) => `この会場の全レースで、${x}号艇が1着のレースがまだ無い`,
  partVenueAll: "会場の全レースの値",
  followVenueAll: (venue) => `${venue ?? ""}の全レース`,
  // 相手レンズの図（D-46）。●2着以内・○3着以内を同じ行に置く。値は艇ごとの範囲（深掘り・買い目と同じ）
  placeTitle: "●2着以内・○3着以内（右ほど高い）",
  placeNote: "艇ごとに、その艇の深掘りと同じレースでの割合",
  placeTop2: "2着以内",
  placeTop3: "3着以内",
  placeFew: (n) => `${n.toLocaleString("ja-JP")}件（少ない）`,
  followScope: (label, boat, n) =>
    `${label} ${boat}号艇が1着の${n.toLocaleString("ja-JP")}件`,
  followCount: (k) => `${k.toLocaleString("ja-JP")}件`,
  races: (k, n) =>
    `${k.toLocaleString("ja-JP")}/${n.toLocaleString("ja-JP")}レース`,
  venueAllN: (venue, n) => `${venue}の全レース ${n.toLocaleString("ja-JP")}件`,
  whyToggle: "件数が上の枠と違う理由",
  whyRefund: (n, p, n2, p2) =>
    `ここは返還のあったレースも含める（${n}件・${p}%）。上の枠は除く（${n2}件・${p2}%）`,
  whyVenueRefund: (venue, n, p, n2, p2) =>
    `${venue}の全レースも同じ: 含めると ${n}件・${p}%、除くと ${n2}件・${p2}%`,
  whyFellBack: (venue, n) =>
    `${venue}で級の並びが同じは${n}件と少ないので、全国のレースを集めた`,
  whyVenueScope: (venue) =>
    `ここは${venue}のレースを集めた。上の枠は全国のレースを集めた`,

  // 展開（TC-H・TC-S・TC-E）。形・手がかり・進入の名前は龍神ソナー（aiPredictionTab.analogy.scenario）と同じ
  formNames: Object.freeze({
    flat: "横一線",
    wall: "内3艇そろう",
    d2: "2コース凹み",
    d3: "カド受け凹み",
    kado: "カド一撃",
    d1: "イン凹み",
    dash: "ダッシュ勢先行",
  }),
  hintConds: Object.freeze({
    kado4: "4コース（カド）の平均STが、1〜3コースのどれよりも早い",
    kado4_02: "4コース（カド）の平均STが、1〜3コースのどれよりも.02以上早い",
    in_slow02: "1コースの平均STが、2コースより.02以上遅い",
    in_fastest: "1コースの平均STが、6艇で一番早い",
    d2_slow01: "2コースの平均STが、1・3コースのどちらよりも.01以上遅い",
    d3_slow01: "3コースの平均STが、2・4コースのどちらよりも.01以上遅い",
    dash03: "4〜6コースの平均STの和が、1〜3コースの和より.03以上早い",
    flat03: "6艇の平均STの差（最も遅い−最も早い）が.03以内",
  }),
  entryNames: Object.freeze({
    waku: "枠なり",
    mae6: "前付けあり（6号艇）",
    mae5: "前付けあり（5号艇）",
    mae56: "前付けあり（5・6号艇）",
    maeOther: "前付けあり",
    mae: "前付けあり（1号艇イン）",
    inlost: "1号艇がインを取られた",
  }),
  // 手がかりは平均ST から出していると札に書く（ファン評価 PR4 1周目 指摘8）。割合は図の上の結論に出し、札には入れない（spec D-47 (2)）
  hintMark: (form) => `★平均STの手がかり（${form}）`,
  // 展示後の各艇の展示タイムの6艇の順位（spec D-47 (2)）
  // 「展示{r}位」だと展示ST の順位に読める（ファン評価 1周目 指摘1）。展示タイムと書く
  exhRankTag: (r) => `展示タイム${r}位`,
  // 展示後の展示ST の入口（平均ST の点が無いレースでも入れる。ファン評価 1周目 指摘3・4）
  exhStOpen: "展示STを6艇で比べる",
  // 直近30走に切り替えても、手がかりは「このコース」の平均ST で見ている（ファン評価 1周目 指摘2）
  flowHintBasis: "手がかりは平均ST（このコース・枠なり）で見ている。図は直近30走",
  // 何の形のときの攻め手かを書く（同 指摘9）
  attackMark: (form) => `${form}なら攻め手`,
  // 買い目の図の「過去の1着」がどの範囲の値か（艇ごとに違う。271 の指摘の型「どのレースから出した数字か」）
  // 承認モック v2 の1文（BOA-831、デザイナー役 P2-4）。件数は各艇の割合の括弧に出す
  pastWinNote: (target = 1) =>
    `過去の${TARGET_LABEL[target]}＝艇ごとに、その艇の深掘りと同じレースでの割合`,
  pastLabel: (target = 1) => `過去の${TARGET_LABEL[target]}`,
  pastText: (k, n) =>
    `${Math.round((k / n) * 100)}%（${k.toLocaleString("ja-JP")}/${n.toLocaleString("ja-JP")}）`,
  // 図の行の人気の札。着順を替えても値は1着になる組のオッズのまま（D-44 (2)）。
  // 締切前は3連単の合成で、公式の単勝人気と別物と分かる名前にする（BOA-990、2026-10-28 オーナー決定 案 c）。
  // 締切後は公式の単勝の締切時オッズ（popLabelWin。同日のオーナー決定）
  popLabel: "3連単から見た1着人気",
  popLabelWin: "1着人気（公式の単勝）",
  // 優勝戦・準優勝戦の日でも、展開はラウンドを問わずに集める（形・進入の件数が要るため）。そうと分かる呼び名にする
  flowScopeLabel: (final) =>
    final ? "全国・級の並びが同じ（予選も含む）" : "全国・級の並びが同じ",
  flowShapeHeading: "本番のスタートの形",
  // 図の上の結論（spec D-47 (3)、承認モック v2）
  flowShapeRow: "本番でこの形になるのは",
  flowShapeBase: (miss, hit) =>
    `平均STの手がかりが当てはまらないときは ${miss}%。なりやすい形でも、${100 - hit}%のレースはこの形にならない`,
  exhBand: Object.freeze({ top: "1〜2位", mid: "3〜4位", low: "5〜6位" }),
  // 文末は件数で分ける（30件未満は「…のときは4件だけ」。wording-editor の指摘: 「1着」の後に件数の注記を続けると文がつながらない）
  // 区分と母数を言葉で書く（ファン評価 1周目 指摘5）。攻め手は条件つきなので「攻める」と言い切らない（同 指摘6）
  flowToday: (att, rank, band, form) =>
    `今日の展示: 攻め手の${att}号艇は展示タイム${rank}位。${form}で攻め手が展示タイム${band}のとき`,
  flowTodayWin: "1着",
  flowTodayFew: (n) => `は${n}件だけ（少ないので割合は出さない）`,
  // 形が2つ以上当てはまるときの選択（承認モック v2 ④）
  flowFormPick: "本番のスタートの形を選ぶ",
  // 押せると分かるように（PR-2 ファン評価 1周目 指摘7）
  flowFormPickNote: (n) => `当てはまる形が${n}つ。押すと下が変わる`,
  // もし{形}になったら（spec D-47 (4)）
  flowTechHeading: (att, w) => `攻め手の${att}号艇が1着の${w}件の決まり手`,
  flowTechNames: Object.freeze({
    makuri: "まくり",
    makurizashi: "まくり差し",
    sashi: "差し",
    other: "ほか",
  }),
  flowTechVal: (p, k) => `${p}%（${k}件）`,
  flowExactaOf: (form) => `${form}のときによく出た2連単`,
  flowTrifectaToBet: "よく出た3連単は買い目レンズ",
  // 今日の展示が枠なりでないとき（PR-2 ファン評価 1周目 指摘6）
  flowNotWaku: (type) =>
    `今日の展示は${type}。下の数字は枠なりのレースで集めた`,
  // 今日の展示を入れると（spec D-47 (5)）
  exhHeading: "今日の展示を入れると",
  exhPending: "展示の後に分かる（攻める艇・1号艇の展示タイムの順位ごとの割合）",
  exhAttTitle: (att, rank) =>
    `攻め手の${att}号艇${rank ? `（展示タイム${rank}位）` : ""}: 展示タイムの順位ごとの1着`,
  exhB1Title: (rank) =>
    `1号艇${rank ? `（展示タイム${rank}位）` : ""}: 展示タイムの順位ごとの逃げ`,
  exhTodayTag: "今日",
  exhFew: (n) => `${n}件だけ（少ないので割合は出さない）`,
  exhNat: (ps) =>
    `全国の全レースでは 1〜2位 ${ps[0]}%・3〜4位 ${ps[1]}%・5〜6位 ${ps[2]}%`,
  // 進入（spec D-47 (6)）。全国の値（本番 DB 2026-04-10〜10-10。展開レンズの統計検証、spec「統計検証」の節）
  entryNatWaku: "全国で、展示が全艇枠なりのとき本番も全艇枠なりは",
  entryNatWakuK: 3602,
  entryNatWakuN: 3862,
  // オリジナル展示（spec D-47 (7)）。直線・秒数・形ごとは出さない。効き目は 2,844R の検証（spec「統計検証」の節）
  // 機力レンズの測定項目（直線を含む）と食い違わないよう、出す2項目を見出しで言う（PR-2 ファン評価 1周目 指摘5）
  orgHeading: (venue, kinds) =>
    `オリジナル展示${venue ? `（${venue}）` : ""}: ${kinds.join("・")}の一番`,
  orgBothBest: (boats) =>
    `${boats.join("・")}号艇: 一周・まわり足とも6艇で一番`,
  orgBest: (kind, boats) => `${kind}: ${boats.join("・")}号艇が6艇で一番`,
  orgEffect:
    "一周・まわり足が6艇で一番の艇は1着が多い（2〜6コースの1着: 一周1位 16%・ほか 8%、まわり足1位 13%・ほか 8%。展示タイムの順位をそろえても残る差。1コースでも同じ向き）",
  orgVenueNote: "会場ごとに測る区間が違うので、この会場の中での順位で見る。",
  orgToPower: "秒数は機力レンズ",
  flowMissBar: "当てはまらないとき",
  flowHintSource: "平均ST（このコース・枠なり・直近30走）の並び。展示STではない",
  // 展開レンズの展示前の横軸の切り替え（BOA-815 案A。龍神ソナーと同じ「このコース｜直近30走」）
  stBasisGroup: "使う平均ST",
  stBasis: Object.freeze({ course: "このコース（枠なり）", overall: "直近30走" }),
  stFilled: "全体で補った",
  flowCourseNote:
    "枠なりのレースでこの枠を走った直近30走の平均（F・Lを除く、前日まで）。この枠の走が5走未満の艇は、直近30走（どの枠でも）で補って「全体で補った」と出す",
  // v16 の保存が無いレース（808-6）。正本は v16 の値なので、別の値で埋めずに理由を書く
  stNoData:
    "このレースは平均ST（直近30走）を出せない（前日までの値がまだ無い）",
  flowExhForm: (form) => `展示も${form}`,
  flowNoHint: "平均STの並びに、当てはまる手がかりは無い",
  flowIfHeading: (form) => `もし${form}になったら`,
  flowFormScope: (label, n) =>
    `${label}・枠なり ${n.toLocaleString("ja-JP")}件`,
  flowFirstBoat: "1着の艇",
  flowTopTrifecta: "よく出た3連単",
  // もし{形}になったら の1着-2着の組（BOA-831 案2、spec D-44 (4)）
  flowTopExacta: "よく出た2連単",
  flowFew: "件数が少ないので割合は出していない",
  entryHeading: "進入",
  entryToday: (type) => `今日の展示は${type}`,
  entryB1: (type) => `${type}のとき、1号艇の1着`,
  entryPre: "展示の後に今日の進入が出る",
  entryNoPast: "このレースは過去レースの傾向がまだ無い",
  simTechHeading: (label) => `${label}の決まり手`,
  simB1: (k, p) => `1着は1号艇 ${k}件（${p}%）`,
  trifectaCount: (combo, k) => `${combo}（${k}件）`,
  // 上限で切った後ろに、境目と同じ件数の組が残るとき（BOA-838。文言は wording-editor 2026-10-13）
  comboTiesMore: ({ n, k }) => `同じ${k}件の組がほかに${n}組`,

  // 機力（TC-X1・T5・T6・T9・T10）
  powerExhHeading: (venue, kinds) =>
    kinds.length
      ? `展示（${venue}のオリジナル展示: ${kinds.join("・")}）`
      : "展示",
  colBoat: "艇",
  colExh: "展示",
  colExhSt: "ST",
  colWeight: "体重(kg)",
  colTilt: "チルト",
  weightLight: "軽",
  powerLegendBest: "金枠＝6艇で一番速い（小さいほど良い）",
  powerLegendNone: "体重・チルトは良し悪しを付けない（軽＝一番軽い）",
  partsNone: "部品交換 全艇なし",
  partsBoats: (boats) => `部品交換 ${boats.join("・")}号艇`,
  // 展示前は展示の値の名前（チルト・部品交換）も出さない（screens「状態」展示前）
  // 機力の要約の結論（問い「足が良いのは？」への答えを先に。デザイナーのレビュー P2-8）
  // 一番の艇が同じ項目は1つにまとめる（BOA-808 2）。例: 「展示タイム・モーター2連率は4号艇（6.83秒・38.5%）、一周・まわり足は1号艇（37.31秒・11.49秒）が一番」
  powerConclusion: (items) => {
    const groups = [];
    for (const it of items) {
      const key = it.boats.join("・");
      const g = groups.find((x) => x.key === key);
      if (g) g.items.push(it);
      else groups.push({ key, items: [it] });
    }
    if (!groups.length) return "";
    return `${groups
      .map(
        (g) =>
          `${g.items.map((it) => it.label).join("・")}は${g.key}号艇（${g.items.map((it) => it.text).join("・")}）`,
      )
      .join("、")}が一番`;
  },
  powerPre: "展示タイム・オリジナル展示などの展示の値は、展示の後に出る",
  motorHeading: "モーター2連率（6艇）",
  motorChip: (boat, top, v) =>
    `${boat}号艇は6艇で${top ? "一番高い" : "最下位"}（${v}%）`,
  motorChipRate: (top, p, base) =>
    `${top ? "一番高い" : "一番低い"}とき 1着 ${p}%（全体 ${base}%）`,
  tiltMark: (v) => `チルト${v > 0 ? "+" : ""}${v}`,
  partsMark: "交換",

  // 買い目（FR-8・FW-18・FW-19）
  betBoxHeading: (points) => `組んだ買い目（${points}点）`,
  manshuHeading: "万舟の割合（3連単1万円以上）",
  simTopHeading: (label) => `${label}でよく出た3連単`,
  // 回数と母数は「N件中n件」（「n/N」は日付に読める。docs/knowledge/number-wording.md、2026-12-02）
  simTopCount: (k, n) => `${n.toLocaleString("ja-JP")}件中${k}件`,
  colCount: "件数",
  colSimilar: "類似",
  similarColNote: (n) =>
    `列「類似」は類似レース${n}件のうち、この組で決まった回数（オッズと掛け合わせない）`,

  // 深掘り（FR-5、screens「操作できる要素の名前」）
  deepRegion: (boat) => `${boat}号艇の詳しい情報`,
  deepMeta: (cls, age, weight) =>
    [cls, age != null && `${age}歳`, weight != null && `${weight}kg`]
      .filter(Boolean)
      .join("・"),
  // 成績から付けた札（D-41。札は「項目名 6艇中N位」、押すと値と次の艇の値。オーナー 12/8）
  featTitle: "成績から付けた札",
  feat: Object.freeze({
    stFast: (r) => ASSIST_COPY.factMark("平均ST（直近30走）", r),
    seriesGood: (r) => ASSIST_COPY.factMark("今節の平均着順点", r),
    recentWin: (r) => ASSIST_COPY.factMark("直近30走の1着率", r),
    natTop: (r) => ASSIST_COPY.factMark("全国勝率", r),
    locTop: (r) => ASSIST_COPY.factMark("当地勝率", r),
    locNone: "当地の記録なし",
    tech: (t, wins, k) => `勝ち決まり手 ${t}（1着${wins}回中${k}回）`,
  }),
  featWhy: Object.freeze({
    stFast: (v, n) => `平均ST（直近30走） ${v}（次に早い艇 ${n}）`,
    seriesGood: (v, n) => `今節の平均着順点（前日まで） ${v}点（次の艇 ${n}点）`,
    recentWin: (v, n) => `直近30走の1着率 ${v}（次の艇 ${n}）`,
    natTop: (v, n) => `全国勝率 ${v}（次の艇 ${n}）`,
    locTop: (v, n) => `当地勝率 ${v}（次の艇 ${n}）`,
    locNone: "当地勝率の記録が無い",
    tech: (wins, t, k) => `直近90日の1着${wins}回のうち${t}が${k}回（6艇の比べではない）`,
  }),
  kvSt: "平均ST",
  kvPretest: "前検タイム",
  kvTech: "勝ち決まり手",
  kvCourse: (c) => `${c}コースで走ったとき`,
  courseWin: (k, n) => `1着 ${k}/${n}走`,
  // courseAssumedSub: 展示進入が無いうちは艇番どおりのコースとみなす（前付けがあるレースでは実際の進入とずれる）
  courseNote: "進入コース・直近2年", courseAssumedSub: "艇番どおりに入る想定",
  // 走数を出す。5走未満は直近30走で補った値（BOA-815 方針4）
  stCourseChip: (v, n, filled) =>
    filled ? `このコース（枠なり） ${v}（全体で補った）` : `このコース（枠なり） ${v}（${n}走）`,
  kvStLabel: "平均ST（直近30走）",
  stVenueChip: (venue, v) => `${venue} ${v}`,
  seriesRank: (rank) =>
    rank === 1
      ? "6艇で一番高い"
      : rank === 6
        ? "6艇で一番低い"
        : `6艇で${rank}番目`,
  beforeToday: "前日まで",
  seriesAvgNote: (n, sum, final) =>
    `前日までの今節 ${n}走の平均（${sum}点÷${n}走。F・失格は0点）${final ? "。準優勝戦の着順も入る" : ""}`,
  todayRun: (r, f) => `今日 ${r}R ${f ?? "—"}着（点に入れない）`,
  runsToggle: "1走ずつの表",
  pretest: (t, rank) => `${t}${rank ? `（参加艇で${rank}位）` : ""}`,
  techLine: (wins) => `1着${wins}回: `,
  techItem: (t, k) => `${t}${k}回`,
  techNone: "直近90日の1着なし",
  // 期間を書く（コースの1着「直近2年」と並ぶので、何の期間か分からないと矛盾して見える。同 指摘2）
  exhStChip: (v) => `展示ST ${v}`,
  tiltChip: (v) => `チルト ${v}`,
  captionMeet: (venue) => `今節の各走（${venue}）`,
  captionPrior: "今節より前の5走",
  colDay: "日",
  colDate: "日付",
  colVenue: "場",
  colRace: "R",
  colCourse: "進入",
  colSt: "ST",
  colFinish: "着",
  colPoints: "点",
  todayRow: "今日",
  avgRow: (avg, sum, cnt) => `平均 ${avg}＝${sum}点÷${cnt}走`,
  avgNote: "（今日の走は入れない）",
  courseMissing: "進入「—」＝記録なし",
  meetTabLink: "得点率・ST の推移（出走表とタブ › 今節）›",
  // 直前情報タブ「今節の足の推移と着順」への導線（BOA-885、2026-10-16 オーナー承認の文言）
  meetFormLinkPower: "今節の足の推移を見る（直前情報タブ）→",
  meetFormLinkDeep: (boat) => `${boat}号艇の今節の足の推移 →`,
  noRunsData: "表示できるデータがありません",

  // v16 の状態（FR-11、v16 screens「状態」にそろえる）
  stateAbsent: "欠場があったため、過去レースの傾向は出していません",
  stateNotSaved: "このレースは、過去レースの傾向を表示できるデータがありません",
  stateReflecting: "展示の結果を反映しています",

  // ---- 用語の「?」と「傾向 ›」（spec D-8・D-15、screens「説明の種類」） ----
  termAria: (term) => `${term}とは`,
  theoryAria: (name) => `${name}の過去レースの傾向`,
  trend: "傾向 ›",
  factsPreExhibition: "展示タイムの材料は展示の後に分かる",

  // ---- セオリーカード（FR-6、screens S-1b） ----
  theoryCond: "条件",
  theoryLikely: "起きやすいこと",
  theoryPast: "過去レースの傾向",
  theoryPrep: "過去レースの傾向: 準備中（まだ集めていない）",
  theoryTodayHit: (t) => `今日当てはまる（${t}）`,
  theoryTodayMiss: (t) => `今日は当てはまらない（${t}）`,
  theoryTodayPending: (t) => `今日: ${t}`,
  theoryAlso: "同じ条件に関係するセオリー（向きが逆のものも並べる）",
  theoryFoot: "「〜が起きやすい傾向」で、当てはまってもそうならないことがある",
  // 期間はシートの「期間: …」の1行に任せる。中の棒は会場の全レースと全国・級の並びが同じなので「全国」と書かない（M2 ファン評価 1周目 P2）
  theorySince: "過去レース",
  theoryNotHappened: (p) => `攻める艇が1着にならなかった ${p}%`,
  theoryAttackWin: (boat) => `攻める艇（${boat}号艇）の1着`,
  theoryB1Win: "1号艇の1着",
  theoryFormAfter: "スリットの形はレースの後に分かる（もしこうなったら）",
  // スリットの形は本番の結果なので「今日当てはまる」とは書かない（ファン評価 PR5 1周目 指摘2）
  theoryTodayFormHint: (p) =>
    `平均STの手がかりあり。本番でこの形になったのは${p}%（形はレースの後に分かる）`,
  theoryTodayFormExhibition: "展示がこの形（本番の形はレースの後に分かる）",
  theoryPendingForm: "展示の形は展示の後に分かる",
  theoryPendingEntry: "進入は展示の後に分かる",
  theoryMissForm: "今日の展示はこの形ではない",
  theoryHintTitle: (form) => `平均STの手がかり（${form}）`,
  theoryHintLikely: (form) => `本番のスタートが「${form}」になりやすい`,
  theoryHintHit: (form) => `当てはまるとき、本番が${form}に`,
  theoryHintNotDecisive: (form) =>
    `当てはまっても、${form}にならない方が多い（決め手ではなく手がかり）`,
  theoryTodayHint: (vals) =>
    `平均STの並びが条件に合う（このコース・枠なり・直近30走: ${vals}）`,
  theoryMissHint: "平均STの並びは条件に合わない",
  theoryEntryShare: (name) => `${name}になったレース`,
  theoryFactTitle: (name, boat) => `${boat}号艇の${name}`,
  theoryFactCond: (name, good, bad) => `${name}が6艇で一番${good}／一番${bad}`,
  theoryFactLikely: (boat, target = 1) =>
    `${boat}号艇の${TARGET_LABEL[target]}の割合が変わる`,
  theoryFactWhen: (word) => `一番${word}とき`,
  theoryFactToday: (boat, pos) => `今日の${boat}号艇は6艇で${pos}`,
  theoryFactFinalOff:
    "優勝戦・準優勝戦の日は、点の順位がほぼ枠の順になるので「今日」は出さない",
  theoryVenueTitle: (venue) => `${venue}のイン（1号艇）`,
  theoryVenueCond: (venue) => `${venue}の全レース`,
  theoryVenueLikely: "1号艇の1着の割合は会場ごとに違う",
  theoryVenueAll: (venue, n) =>
    `${venue}の全レース ${n.toLocaleString("ja-JP")}件で、1号艇の1着`,
  theoryVenueNote:
    "範囲が違う2つ。並べて見るだけで、上がる・下がるとは読まない",
  theoryWindTitle: (speed) =>
    speed != null ? `今日の風（${speed}m）` : "今日の風",
  theoryWindCond: (venue, band) => `${venue}・風速${band}のレース`,
  theoryWindLikely: "艇番ごとの1着の割合が、風を問わないときとどう違うか",
  theoryWindScope: (venue, band) => `${venue}・風速${band}`,
  // 今日の風の向き（ホームストレッチに対して。BOA-809）
  windRelation: Object.freeze({
    tail: "追い風",
    head: "向かい風",
    cross: "横風",
  }),
  theoryWindToday: (dir, speed, rel = null) =>
    `今日は${dir}${speed}m${rel ? `・${rel}` : ""}`,
  // 当てはまる・当てはまらないは札（今日当てはまる／当てはまらない）が言うので、文は今日の風だけ
  theoryWindTodayRel: (rel, speed) => `今日は${rel ?? ""}${speed}m`,
  theoryTodayHere: "今日はこちら",
  theoryPendingWind: "風は展示の後に分かる",
  // 表は風速の区分だけ（向きを区別しない）。今日の向きは「今日当てはまる」の行に書く（BOA-809）
  theoryWindMixed: "表は追い風・向かい風が混ざった値",
  theoryWindCols: ["艇", "この風", "風を問わず", "差(pt)"],
  // 棒の中の線（ファン評価 PR5 1周目 指摘12）
  theoryBarLegend: "棒を押すと件数とぶれ幅（件数が少ないほど広い）が開く",
  tidePrep: "潮位は準備中",
  theoryTodayBoat: (boat, t) => `${boat}号艇は${t}`,
  theoryTodayRound: (round) => `今日は${round}`,
  theoryTodayX1: (v, rank) => `今日の1号艇は ${v}（6艇で${rank}番目）`,
  theoryPendingExhibition: "展示の後に分かる",
  theorySujiRelated: (form, att, n, list) =>
    `関連する実データ: ${form}（攻める艇は${att}号艇）になったレース${n.toLocaleString("ja-JP")}件では、よく出た3連単は ${list}`,
  // 図の印・機力の札の名前（押すとセオリーカード）
  exhBiasMark: "展示の偏り",
  // 印の名前は「{印}（{n}号艇）」。「{n}号艇 」で始めない（艇の行のボタン「{n}号艇 {苗字}」と読み分ける）
  markName: (text, boat) => `${text}（${boat}号艇）`,
  sujiChip: ["スジのセオリー", "3まくり→3-4／まくり差し→3-1"],
  powerTheory: Object.freeze({
    x1: "1号艇は展示が速く出やすい",
    tilt: "チルト",
    weight: "体重",
  }),
  roundTheory: (round) => `${round}のスタート`,
  theoryHintButton: "★ 手がかり ›",
  theoryExhGap: "展示タイムの差",
  partsTheory: "部品交換",

  // ---- 会場の特徴（D-14・D-18・D-35・D-37） ----
  venueTitle: (venue) => `${venue}の特徴`,
  venueAria: (venue) => `${venue}の特徴`,
  waterType: Object.freeze({ fresh: "淡水", brackish: "汽水", sea: "海水" }),
  waterTide: "（潮の満ち引きがある）",
  // 型は venues の cluster（モデル調整用の分類）ではなく、この会場の1号艇の1着を全国の全レースと比べて書く
  // （桐生 51% が「イン強い」と出た。ファン評価 PR5 1周目 指摘1）
  venueType: "イン（1号艇）",
  // 高め・低めの判定語は出さず、値と全国の値を括弧で並べる（BaseBar と同じ形。plan.md §14、G1 束5b）
  venueTypeWord: (p, base) => `1着 ${p}%（全国 ${base}%）`,
  venueWater: "水質",
  venueB1: (venue, n) =>
    `1号艇の1着: ${venue}の全レース ${n.toLocaleString("ja-JP")}件（2019/4/1〜）`,
  venueTechCount: (n, n90) =>
    `直近1年 ${n.toLocaleString("ja-JP")}件。薄い帯は直近90日 ${n90.toLocaleString("ja-JP")}件`,
  // ↑↓ の代わりに符号つきの差（plan.md §14、G1 束5b）。出すのは割合がはっきり離れた決まり手だけ（D-37）
  // 差は丸める前の差を丸めて渡す（丸めた2つの率から引くと画面の差とずれる。number-wording.md）。書き方は BaseBar と同じ「+3ポイント」
  venueTrend: (t, p90, prev, d) =>
    `${t} 90日${p90}%／前${prev}%（${d > 0 ? "+" : ""}${d}ポイント）`,
  venueNote:
    "集めた期間が違う（1号艇の1着は2019年から、決まり手は直近1年）。90日と前の割合は、直近90日とそれより前の275日がはっきり離れた決まり手だけに出す。（　）の差は90日の割合から前の割合を引いた値",
  tide: "潮",
  stScaleDir: "◀ 早い　　　遅い ▶",
  venueTide: "潮の傾向",
  venueTech: "決まり手",
  venueLink: (venue) => `${venue}の会場ページで詳しく見る ›`,

  // ---- ガイド（FR-10、screens S-1c）。各段1文（40字以内） ----
  guideRegion: "ガイド",
  guideStep: (i, n, step) => `ガイド ${i}/${n} ${step}`,
  guideNext: "次へ",
  guidePrev: "戻る",
  guideDone: "おわり",
  guide: Object.freeze([
    { step: "①堅い？荒れる？", q: "このレースは堅い？荒れそう？" },
    { step: "②1号艇", q: "1号艇は逃げられそう？" },
    { step: "③壁と攻める艇", q: "スタートでどこが凹み、誰が攻める？" },
    { step: "④足", q: "足が良いのは？" },
    // ⑤相手（spec D-46。ガイドは6段）
    { step: "⑤相手", q: "2着・3着に残るのは誰？" },
    { step: "⑥買い目", q: "買い目を組んで、オッズに見合うか確かめよう" },
  ]),
  guideRoughSubNone: "1号艇の1着と万舟を、全国の全レースと比べる",
  guideAxisSub: "大きい数字が1号艇の1着率。札は今日の6艇での順位",
  guideFlowSub: (form, p, att) =>
    att
      ? `${form}の手がかりあり（本番${p}%）。なれば${att}号艇が攻める`
      : `${form}の手がかりあり（本番${p}%）`,
  guideFlowSubNone: "当てはまる手がかりは無い。図はスタートの早さ",
  guidePowerSubPost: "金枠が6艇で一番速い。1号艇は展示が速く出やすい",
  guidePowerSubPre: "展示は展示の後に出る。今はモーター2連率を見る",
  guidePlaceSub: "●が2着以内・○が3着以内。行の＋で相手を候補に",
  guideBetSub:
    "券種を選び、段ごとに候補を押して組む。合成オッズ1.0未満はトリガミ",
});

/**
 * 用語の「?」（D-8・D-15・D-32）。長い説明は箇条書き・表・絵にする。
 * lead＝1行目、items＝箇条書き、points＝今節の平均着順点の配点の表、classes＝級の並びの絵、stScale＝平均ST の目盛り
 */
export const GLOSSARY = Object.freeze({
  級: { lead: "選手の格付け。上から A1・A2・B1・B2。半年ごとに成績で決まる" },
  F: {
    lead: "フライング（スタートの早すぎ）の回数",
    items: ["持っていると罰則が重くなるので、スタートを控えやすい"],
  },
  全国勝率: {
    lead: "全国のレースの成績を点にした平均（1着ほど高い）。高いほど強い選手",
  },
  当地勝率: { lead: "この会場での勝率。高いほどこの水面が得意" },
  直近30走の1着率: {
    lead: "前日までの直近30走で1着だった割合",
  },
  平均ST: {
    lead: "スタートタイミング（大時計が0秒を指してからスタートラインを通るまでの秒数）の平均。直近30走、Fを除く",
    items: [
      "「このコース（枠なり）」は、枠なりのレースで今日と同じ枠を走ったときだけの平均",
      "0に近いほど早い",
    ],
    stScale: true,
  },
  今節の平均着順点: {
    lead: "この節の前日までの着順を点にした平均（配点は下の表）。ドリーム戦などの特別な配点も事故の減点も入れないので、公式の得点率とは値が違う",
    points: true,
  },
  モーター2連率: {
    lead: "このモーターが、使われてから2着以内に入った割合。高いほど良いモーターと言われる",
  },
  前検タイム: {
    lead: "節の初日の前に、モーターの調子を見るために測るタイム。小さいほど速い",
    items: ["順位は、その節に参加する全艇の中での順番"],
  },
  勝ち決まり手: {
    lead: "この選手が直近90日に1着になったときの決まり手の内訳。どんな勝ち方が多い選手か",
    period: "期間: 直近90日",
  },
  成績から付けた札: {
    lead: "成績の値から機械的に付けた札（評判ではない）",
    items: ["札を押すと、何の値から付けたかが出る"],
  },
  展示: { lead: "展示航走（本番前の試走）のタイム。小さいほど速い" },
  一周: {
    lead: "オリジナル展示の1周のタイム。小さいほど速い",
    items: ["測る項目は会場ごとに違う"],
  },
  まわり足: {
    lead: "オリジナル展示の、ターンの区間を測ったタイム。小さいほど速い",
    items: ["測る区間は会場ごとに違う"],
  },
  直線: {
    lead: "オリジナル展示の、直線の区間を測ったタイム。小さいほど速い",
    items: ["測る区間は会場ごとに違う"],
  },
  展示ST: {
    lead: "展示航走のスタートタイミング。0に近いほど早い",
    items: ["本番のスタートとは別"],
  },
  類似レース: {
    lead: "全国の過去レース（2019/4/1〜）のうち、次がそろうレース。龍神ソナーの「類似レース」と同じ",
    items: [
      "1号艇の級",
      "勝率トップの艇",
      "1号艇と勝率トップの全国勝率の差の段階",
      "ラウンド（優勝戦・準優勝戦の日だけ）・グレード（G1・SG の日だけ）",
      "級の並びは問わない。返還のあったレースも含める",
    ],
  },
  "全国・級の並びが同じ": {
    lead: "全国の過去レース（2019/4/1〜）で、6艇の級の艇数と1号艇の級が今日と同じレース",
    items: ["艇番の並び（2〜6号艇の枠）・ラウンド・勝率は問わない"],
    classes: true,
  },
  全国の全レース: {
    lead: "比べる基準",
    items: [
      "全国24場の全レース（2019/4/1〜、返還を除く）",
      "1レースを1件として出した割合。会場ごとや選手ごとの平均ではない",
      "各棒の括弧の値が全国の全レース",
    ],
  },
  万舟: { lead: "3連単の払戻が1万円以上になったレース" },
  合成オッズ: {
    lead: "組んだ買い目のどれが当たっても同じ払戻になるように買ったときの、全体の倍率（理論値）",
    items: [
      "100円単位に丸めると組ごとに少しずれる",
      "1.0未満だと、当たっても賭けた金額を下回る（トリガミ）",
      "拡連複は同じレースで複数の組が当たることがあるので出さない（組ごとの払戻の下限で見る）",
    ],
  },
  トリガミ: { lead: "当たったのに、払戻が賭けた合計を下回ること" },
  人気: {
    lead: "その券種の全通り（3連単120通り・3連複20通り・2連単30通り・2連複15通り・拡連複15通り）のオッズが低い順の順番（拡連複は下限の順）。1番人気が一番売れている",
  },
  過去の1着: {
    lead: "この艇番・この級で、差がつく材料と同じ集めたレースで1着になった割合",
  },
  均等払戻: {
    lead: "どれが当たっても払戻がほぼ同じになるように、オッズが低い組ほど多く買う配分",
    items: ["「均等」はどの組も同じ金額で買う配分"],
  },
  差がつく材料: {
    lead: "過去レースで、その項目が6艇で一番良いときと一番悪いときに、1着の割合がどれだけ違ったか",
    items: [
      "差が大きい項目ほど着順に関係していた",
      "「6艇中◯位」は今日その艇の順位。金の線は、一番良いときと一番悪いときのぶれ幅が重ならない材料だけ。件数が少ない材料は差が偶然でも動くので、「詳しく」で件数と棒を見る",
      "過去の割合で、原因とは限らない",
    ],
  },
  枠なり: { lead: "6艇が艇番どおりのコースに入ること" },
  // 展開レンズ「今日の展示を入れると」の見出しの「?」。画面から移した読み方（plan.md §14、G1 束5c）
  展示タイムの順位ごとの割合: {
    lead: "今日の展示タイムが6艇の中で何位か（1〜2位・3〜4位・5〜6位）ごとに、攻める艇の1着と1号艇の逃げが過去にあった割合。全国の全レースでは、順位が上の区分ほど攻める艇の1着が多い",
    items: ["件数が少ない区分は、割合の差が偶然でも動く。件数を見て、全国の全レースの値と比べる。1号艇は展示が速く出やすい（同じ選手でも約0.02秒）が、その分を差し引いても順位ごとの差はほとんど変わらない。過去の割合で、原因とは限らない"],
  },
  水質: {
    lead: "海水・淡水・汽水",
    items: [
      "干満差のある会場は潮の満ち引きで水面が変わる（蒲郡・常滑・津は海水・汽水でも干満差なし。公式の場データ）",
      "淡水は体が浮きにくく、体重差が効きやすいと言われる",
    ],
  },
});

// 会場に絞った「{会場}・級の並びが同じ」（BOA-839 フォローアップ）。
// 会場は24場あるためGLOSSARYに静的なキーを24個並べず、「全国・級の並びが同じ」と
// 同じ内容を会場名だけ差し替えて組み立てる（itemsは共有し重複させない）。
const VENUE_CLASS_LINEUP_SUFFIX = "・級の並びが同じ";
export function glossaryForTerm(term) {
  if (GLOSSARY[term]) return GLOSSARY[term];
  if (term.endsWith(VENUE_CLASS_LINEUP_SUFFIX)) {
    const venue = term.slice(0, -VENUE_CLASS_LINEUP_SUFFIX.length);
    return {
      lead: `${venue}の過去レース（2019/4/1〜）で、6艇の級の艇数と1号艇の級が今日と同じレース`,
      items: GLOSSARY["全国・級の並びが同じ"].items,
      classes: true,
    };
  }
  return null;
}
