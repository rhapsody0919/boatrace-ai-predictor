import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { GRADE_LABELS } from "./raceGradeLabels";
import { raceStageLabel } from "../../constants/raceStageConfig";
import { translateTechnique } from "./raceIndicators";
import { finishMarkKeyOf } from "../../utils/prevResult";
import { useHorizontalScrollHint } from "../../hooks/useHorizontalScrollHint";
import HorizontalScrollButtons from "../common/HorizontalScrollButtons";
import { formatStShort } from "../../pure/dataFormat.js";
import "./RaceHistoryTable.css";

/**
 * レース一覧テーブル（日付/会場/R/レース名/グレード/レース種別/枠番/ST/着順/
 * 決まり手/単勝配当）。選手個人ページの「レース一覧」（BOA-159、
 * RacerPerformanceStats.jsx）とレース詳細ページ基本情報タブの「直近5走」
 * （BOA-333、RaceBasicInfoTab.jsx）で同じ見た目を使うために共通化した
 * （2026-09-16、ユーザーフィードバックで両者の表示形式を揃えることに）。
 *
 * ページングは持たない（呼び出し側の責務）。RacerPerformanceStats.jsxは
 * 現在ページ分のrowsだけを渡し、ページャーは呼び出し側で別途描画する。
 * RaceBasicInfoTab.jsxは直近5走（固定件数）をそのまま渡す。
 *
 * 各行はgetRacerRaceHistory()由来のmatchedRaces（aggregateRacerVenueBoatStats）
 * と同じフィールド名に統一している。raceTitle/raceStage/winningTechnique/
 * payoutWinがnullの場合（データ未取得の古いレース等）は「-」表示にフォールバック
 * する。RaceBasicInfoTab.jsx側のデータソース（getRacerScopedRaceStats）も
 * 2026-09-16のレビュー指摘によりこれらの列を取得するよう拡張済み
 *
 * @param {Array} rows - {raceId, date, venueCode, raceNo, raceTitle, raceGrade,
 *   raceStage, boatNumber, startTiming, finishRank, winningTechnique, payoutWin}[]
 * @param {(raceId: string) => string} [buildRaceHref] - 日付セルのリンク先を
 *   決めるオプション関数。デフォルトは`/race/{raceId}`そのまま
 *   （RacerPerformanceStats.jsxが動くページ`/racer/:id`はja専用パスのため
 *   これで挙動が変わらない）。RaceBasicInfoTab.jsxは`/race`が翻訳対象パスの
 *   ため、`useLocalizedPath`で言語プレフィックスを保つ関数を渡す
 *
 * 2026-09-16レビュー指摘: `/race`はsrc/config/languages.jsのTRANSLATED_PATHSに
 * 登録済みの翻訳対象パスのため、列見出し・グレードラベル・決まり手をt()経由に
 * 修正（4言語分のi18nキーをraceHistoryTable名前空間に追加）。GRADE_LABELS
 * （raceGradeLabels.js）はRacerPerformanceStats.jsxのフィルタUI等、ja専用の
 * `/racer`ページでの直接参照向けに残しつつ、このテーブルではt()の
 * デフォルト値として使う（未知のグレードコードのフォールバック表示用）。
 * raceStageはrace_conditions.race_stageの自由記述（「エイトピート」等の
 * イベント固有の節名も含む）で固定語彙のenumではないため翻訳キー化せず、
 * RacerPerformanceStats.jsx（BOA-159）と同じくそのまま表示する
 *
 * 2026-09-16追記（ユーザーフィードバック#4、レビュー指摘で方式変更）: 行全体を
 * クリック可能にした。当初は`<tr onClick={navigate}>` + 内側`<Link>`の
 * stopPropagationで実装したが、(a) `RacerTable.jsx`と同じ実装の重複を生む、
 * (b) モバイルでは本テーブルが横スクロールするため、スワイプ操作がタップと
 * 誤認され意図せず遷移してしまうリスクがある、という指摘を受けて
 * 「stretched link」パターン（`<Link>`に`::after`の疑似要素でrow全体を覆う）
 * に変更した。JSのonClick/useNavigateが不要になり、ネイティブの`<a>`のままの
 * ため中クリック・新規タブで開く・スクリーンリーダー対応も自然に保たれる。
 * ネイティブaタグのクリック判定はブラウザが行うため、スワイプ誤爆の懸念もない
 *
 * 2026-10-01追記（BOA-609）: stretched link をやめ、行の `onClick` に戻した。
 * iOS の WebKit（Safari・Chrome とも）は `<tr>` の `position: relative` を効かせない
 * （Playwright の WebKit で計算値が static）。`::after` の基準が行ではなく、
 * スクロールする箱の外側（`.hscroll-hint`）になり、表全体をスクロールしない
 * 重ね物が覆って、指の横スワイプで表が動かなくなっていた（見出しの位置を指しても
 * リンクに当たった）。上の (b) の懸念は当たらない: ブラウザはスクロールした
 * 操作には click を出さない。日付の `<Link>` は残すので、中クリック・新しいタブ・
 * スクリーンリーダーは従来どおり。行の onClick はリンク自身を押したときは何もしない
 */
/**
 * ## 横スクロール（BOA-455、2026-09-28）
 *
 * 390px幅では、列を削っても削っても収まらない（今節タブで実測: 表480px /
 * 可視308px。最大限omitColumnsした状態で、着順が半分切れ、決まり手・単勝配当は
 * 画面外）。**列を消して収める方針は採らない**。同じ表を選手個別ページ
 * （`/racer/:id`）でも使っており、そちらは会場・レース名まで含めてさらに長い。
 * 呼び出し側の都合で情報を落とすと、選手ページ側の要件まで巻き添えになる。
 *
 * 代わりに2つやる。
 * 1. 右に続くことを知らせる（`useHorizontalScrollHint`。モータ情報タブ・
 *    直前情報タブ・タブバーと同じ手がかり）。黙って切れるのが実害であり、
 *    スクロールすること自体は実害ではない
 * 2. **着順はR番号のすぐ右に置く**（BOA-569）。着順はこの表で最も読まれる列で、
 *    右端寄りだと 375px では初期表示の外（直近10走）か、横スクロールのぼかしの下
 *    （今節タブ）になった。狭い画面ではセルの左右余白も詰める
 *    （`RaceHistoryTable.css` のメディアクエリ）
 *
 * @param {string[]} [omitColumns] 出さない列（"venue" / "raceTitle" / "grade" /
 *   "stage"）。今節タブ（FR-3）は同じ節の走しか並ばず、この4列が全行同じ値に
 *   なる。モバイルでは表が1000px超になり、肝心の進入・ST・着順が初期表示の
 *   外へ押し出されるため省く
 * @param {boolean} [compactDate] 日付を月日だけにする（`9/24`）。同じ節の走
 *   しか並ばない今節タブ向け。選手ページ・直近10走は年をまたぐので既定のまま
 * @param {boolean} [showExhibition] 「展示」列（展示タイムと同レース内の
 *   展示順位）を足す。今節タブが使う。**「初日→直近」の2点比較で
 *   上向き/下向きと断定する表示をやめた代わり**に、走ごとの生の数字を
 *   並べて読み手に委ねる（2026-09-27）
 * @param {boolean} [showEntryCourse] 「進入」列（実際に進入したコース）を
 *   枠番の隣に足す。今節タブ（phase a FR-3）は「日別・進入・着順・ST」を
 *   見せるのが目的で進入が要る。直近10走・選手ページでは出さない
 *   （`actual_course_*` は2025-12-04以降のレースにしか無く、
 *   古い行では「-」が並ぶだけになるため）
 */
// ST の表記。フライングは公式と同じく「F.01」（BOA-583。以前は「F0.01」）。
// F 以外は「0.15」のまま（この表の他の数値と桁をそろえる）
const formatSt = (race) => {
  return race.isFlying
    ? `F${formatStShort(race.startTiming)}`
    : Number(race.startTiming).toFixed(2);
};

// レース種別のセル。区分の訳を出すときは公式表記をツールチップに残し、
// 公式表記のまま出すときは自動翻訳で崩れないよう translate="no"（BOA-621）
function RaceStageCell({ label, official }) {
  if (!label) return <td>-</td>;
  return label.isOfficial ? (
    <td translate="no">{label.text}</td>
  ) : (
    <td title={`${label.text} (${official})`}>{label.text}</td>
  );
}

// 公式の記号はデータ出走表の「今節の前走」と同じ表記にする。日本語以外の
// ページで「エ」「落」を生のまま出さない（BOA-569 ファン評価3周目）
function renderFinishMark(t, mark) {
  const key = finishMarkKeyOf(mark);
  return key ? (
    <abbr title={t(`result.mark.${key}`)}>{t(`dataTable.prevMark.${key}`)}</abbr>
  ) : (
    mark
  );
}

// 着順の色は直近の走の帯（RecentRunsBar）とそろえる。1着＝金、5・6着と
// F・L・転覆などの記号＝赤（race-detail-ui-unify FR-4）。欠場は色を付けない
function finishClassOf(race) {
  return race.finishRank === 1
    ? "race-history-finish-first"
    : race.finishRank >= 5 ||
        (race.finishRank == null && race.finishMark && !race.absent)
      ? "race-history-finish-bad"
      : undefined;
}

function finishContentOf(t, race) {
  return (
    race.finishRank ??
    (race.absent
      ? t("basicInfo.finishAbsent")
      : race.finishMark
        ? renderFinishMark(t, race.finishMark)
        : t("basicInfo.finishUnknown"))
  );
}

function gradeTextOf(t, race) {
  return race.raceGrade
    ? t(
        `raceHistoryTable.grades.${race.raceGrade}`,
        GRADE_LABELS[race.raceGrade] ?? race.raceGrade,
      )
    : "-";
}

function exhibitionTextOf(t, race) {
  if (race.exhibitionTime === null || race.exhibitionTime === undefined) {
    return "-";
  }
  return race.exhibitionRank
    ? t("raceHistoryTable.exhibitionCell", {
        time: Number(race.exhibitionTime).toFixed(2),
        rank: race.exhibitionRank,
      })
    : Number(race.exhibitionTime).toFixed(2);
}

// 「毎回ちゃんと届いているか」は平均STより、そのレースで
// 何番目だったかの方が直接的（日和の「安定率」が答えようと
// している問いに、%より読みやすい形で答える）
function startTimingTextOf(t, race) {
  if (race.startTiming == null) return "-";
  return race.startTimingRank
    ? t("raceHistoryTable.startTimingCell", {
        time: formatSt(race),
        rank: race.startTimingRank,
      })
    : formatSt(race);
}

// 同じ節の走だけが並ぶ表（今節タブ）では年は毎行同じで、390pxの幅を
// 進入・ST・着順から奪うだけになる。月日だけに縮める
function formatDateOf(date, compactDate) {
  return compactDate && typeof date === "string" && date.length === 10
    ? `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`
    : date;
}

function RaceHistoryHead({ t, shows, showEntryCourse, showExhibition }) {
  return (
    <thead>
      <tr>
        <th>{t("raceHistoryTable.date")}</th>
        {shows("venue") && <th>{t("raceHistoryTable.venue")}</th>}
        <th>{t("raceHistoryTable.raceNo")}</th>
        <th>{t("raceHistoryTable.finish")}</th>
        {shows("raceTitle") && <th>{t("raceHistoryTable.raceTitle")}</th>}
        {shows("grade") && <th>{t("raceHistoryTable.grade")}</th>}
        {shows("stage") && <th>{t("raceHistoryTable.stage")}</th>}
        <th>{t("raceHistoryTable.boatNumber")}</th>
        {showEntryCourse && <th>{t("raceHistoryTable.entryCourse")}</th>}
        {showExhibition && <th>{t("raceHistoryTable.exhibition")}</th>}
        <th>{t("raceHistoryTable.startTiming")}</th>
        <th>{t("raceHistoryTable.technique")}</th>
        <th>{t("raceHistoryTable.payout")}</th>
      </tr>
    </thead>
  );
}

// 日付・会場・R・着順のセル
function RaceHistoryLeadCells({ t, race, href, shows, compactDate }) {
  return (
    <>
      <td>
        <Link className="race-history-table-link" to={href}>
          {formatDateOf(race.date, compactDate)}
        </Link>
      </td>
      {shows("venue") && (
        <td>{t(`venues.${race.venueCode}`, race.venueCode)}</td>
      )}
      <td>{race.raceNo !== null ? `${race.raceNo}R` : "-"}</td>
      {/* 着順はこの表で最も読まれる列なので、R番号のすぐ右に置く。
          以前は右から3番目で、375px の直近10走（11列・930px）では
          右へ約640px送らないと見えず、今節タブの日別の表では横スクロールの
          ぼかしに重なっていた（BOA-569） */}
      <td className={finishClassOf(race)}>{finishContentOf(t, race)}</td>
    </>
  );
}

// レース名・グレード・レース種別のセル
function RaceHistoryTitleCells({ t, language, race, shows }) {
  return (
    <>
      {shows("raceTitle") && (
        <td className="race-history-table-title">{race.raceTitle ?? "-"}</td>
      )}
      {shows("grade") && <td>{gradeTextOf(t, race)}</td>}
      {shows("stage") && (
        <RaceStageCell
          label={raceStageLabel(race.raceStage, t, language)}
          official={race.raceStage}
        />
      )}
    </>
  );
}

// 枠番・進入・展示・ST・決まり手・単勝配当のセル
function RaceHistoryResultCells({
  t,
  race,
  showEntryCourse,
  showExhibition,
}) {
  return (
    <>
      <td>{race.boatNumber}</td>
      {showEntryCourse && <td>{race.entryCourse ?? "-"}</td>}
      {showExhibition && <td>{exhibitionTextOf(t, race)}</td>}
      <td>{startTimingTextOf(t, race)}</td>
      <td>
        {race.finishRank === 1 && race.winningTechnique != null
          ? translateTechnique(t, race.winningTechnique)
          : "-"}
      </td>
      <td>
        {race.finishRank === 1 && race.payoutWin != null
          ? t("raceHistoryTable.payoutCell", {
              amount: race.payoutWin.toLocaleString(),
            })
          : "-"}
      </td>
    </>
  );
}

function RaceHistoryRow({
  t,
  language,
  race,
  navigate,
  buildRaceHref,
  shows,
  showEntryCourse,
  showExhibition,
  compactDate,
}) {
  const href = buildRaceHref(race.raceId);
  return (
    <tr
      className="race-history-table-row"
      onClick={(e) => {
        if (e.target.closest("a")) return;
        navigate(href);
      }}
    >
      <RaceHistoryLeadCells
        t={t}
        race={race}
        href={href}
        shows={shows}
        compactDate={compactDate}
      />
      <RaceHistoryTitleCells
        t={t}
        language={language}
        race={race}
        shows={shows}
      />
      <RaceHistoryResultCells
        t={t}
        race={race}
        showEntryCourse={showEntryCourse}
        showExhibition={showExhibition}
      />
    </tr>
  );
}

function RaceHistoryTable({
  rows,
  buildRaceHref = (raceId) => `/race/${raceId}`,
  showEntryCourse = false,
  showExhibition = false,
  omitColumns = [],
  compactDate = false,
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const shows = (key) => !omitColumns.includes(key);
  // 列数・行数が決まってから測り直す（取得前は幅が無く、右に続くと分からない）。
  // 表の幅を変えるプロップは漏れなく並べる。1つでも抜けると、溢れが解消しても
  // 「›」が残る／溢れているのに出ない、という取り残しが起きる
  const { ref, hasMore, hasLess, update, scrollRight, scrollLeft } =
    useHorizontalScrollHint([
      rows.length,
      omitColumns.join(","),
      showEntryCourse,
      showExhibition,
      compactDate,
    ]);
  return (
    <div
      className={`race-history-hscroll hscroll-hint${hasMore ? " has-more" : ""}`}
    >
      <HorizontalScrollButtons
        hasMore={hasMore}
        hasLess={hasLess}
        onMore={scrollRight}
        onLess={scrollLeft}
      />
      <div className="race-history-table-wrapper" ref={ref} onScroll={update}>
        {/* 同じ節の走だけが並ぶ表（今節タブ）では、日付だけだと1日2走の日にどちらの走か分からない。
            日付とRの2列を固定する（PR #1202 ファン評価1周目） */}
        <table
          className={`race-history-table${compactDate && !shows("venue") ? " race-history-table--pin-race" : ""}`}
        >
          <RaceHistoryHead
            t={t}
            shows={shows}
            showEntryCourse={showEntryCourse}
            showExhibition={showExhibition}
          />
          <tbody>
            {rows.map((race) => (
              <RaceHistoryRow
                key={race.raceId}
                t={t}
                language={i18n.language}
                race={race}
                navigate={navigate}
                buildRaceHref={buildRaceHref}
                shows={shows}
                showEntryCourse={showEntryCourse}
                showExhibition={showExhibition}
                compactDate={compactDate}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default RaceHistoryTable;
