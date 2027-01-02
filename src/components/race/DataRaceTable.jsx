/**
 * DataRaceTable - データ出走表（BOA-168）
 * 出走6選手×分析指標の転置マトリクス（行=指標、列=艇番）。
 * レースページの主役としてAI予想ブロック群より上に表示する。
 * 指標の定義（値レンダリング・最良艇判定）はraceIndicators.jsxに集約している。
 * 色分けはレース内相対順位ベース（行ごとに最良セルをハイライト）で、
 * 恣意的な絶対閾値は使わない。全艇同値の指標はハイライトしない。
 *
 * 2026-09-16追記(BOA-304): 直前情報系4指標（展示ST・展示タイム・チルト・
 * 調整重量、+部品交換）は「直前情報」タブ（RaceBeforeInfoTab）へ分離した。
 * buildBasicIndicatorRows（過去実績系のみ）を使う。全指標が必要な箇所
 * （RaceCardDataTable、開催場一覧ページのカード内出走表）は引き続き
 * buildIndicatorRowsを使う
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useRaceAnalysisData } from "../../hooks/useRaceAnalysisData";
import { useSixBoatCourseStats } from "../../hooks/useSixBoatCourseStats";
import { useRacerRunRecords } from "../../hooks/useRacerRunRecords";
import { useNigashiBaseline } from "../../hooks/useNigashiBaseline";
import { buildNigeRows } from "./nigeRows.jsx";
import { usePopularityRows } from "./popularityRecordRow.jsx";
import { buildBasicIndicatorRows } from "./raceIndicators";
import { trackEvent } from "../../utils/analytics";
import TermHintButton from "./TermHintButton";
import RaceGradeAdornment from "./RaceGradeAdornment";
import { useRaceEntryFlyingRows } from "../../hooks/useRaceEntryFlyingRows";
import { useInyaRacerIds } from "../../hooks/useInyaRacerIds.js";
import { useCurrentMeetFlyingBoats } from "../../hooks/useCurrentMeetFlyingBoats";
import InlineFetchError from "../InlineFetchError";
import { useOuterAlertBoats } from "../../hooks/useOuterAlertBoats";
import "./OuterAlertBadgeCard.css";
import FavoriteStarButton from "../common/FavoriteStarButton.jsx";
import BoatCompareTable from "../dataDisplay/BoatCompareTable";
import { useRaceUrlState } from "./PredictionPanelState";
import "./DataRaceTable.css";
import { splitRacerName } from "../../utils/racerName";
import { stickyTableHead } from "../../hooks/stickyTableHead.js";
import { localizePath } from "../../pure/localizePath.js";
import FlyingRowsMissing, { FlyingRowsOff } from "./FlyingRowsMissing";
import { isOuterAlertLiveEnabled } from "../../config/featureFlags";
import { getTodayJST } from "../../utils/dateUtils";

const nameParts = (name) =>
  splitRacerName(name).map((part, i) => (
    <span key={i} className="drt-name-part">
      {part}
    </span>
  ));

// 選手名の見出し（2段目）
function NameHeader({ p, alert }) {
  return (
    <>
      {/* 姓と名を別の塊にする。スマホでは2行に分け、名前の途中で
          折れないようにする（BOA-612。PCでは続けて1行に並ぶ） */}
      {p.racerId ? (
        <Link to={`/racer/${p.racerId}`} translate="no">
          {nameParts(p.name)}
        </Link>
      ) : (
        <span translate="no">{nameParts(p.name)}</span>
      )}
      {/* 5号艇・6号艇アラートの艇。AI予想タブの表と同じ「アラート」の印（オーナー 12/20） */}
      {/* i18n-allow: ja だけ（useOuterAlertBoats が ja のときだけ艇を返す） */}
      {alert && <span className="oapc-alert-tag" data-testid={`drt-alert-${p.number}`}>{isOuterAlertLiveEnabled(getTodayJST()) ? "朝" : ""}アラート</span>}
      {p.racerId && (
        <div className="drt-name-favorite">
          <FavoriteStarButton
            type="racer"
            id={p.racerId}
            name={p.name}
            entry="race_table"
          />
        </div>
      )}
    </>
  );
}

/**
 * データ出走表の注記の下の案内のリンク。縦に並べる（幅のある画面で2本が隙間なく横につながらないように）。
 * 超展開データ（分析ツール）への入口は、基本情報タブの畳みを外した後の行き先（オーナー 2026-11-25）
 */
function GuideLinks({ deepLink }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="drt-guide-links">
      <Link
        to={localizePath(deepLink("attackdefense"), i18n.language)}
        className="drt-guide-link drt-attack-defense-link"
        onClick={() =>
          trackEvent("deep_link_click", {
            tab: "attackdefense",
            link_source: "data_race_table_note",
          })
        }
      >
        {"\u2694\ufe0f"} {t("dataTable.attackDefenseLink")}{"\u00a0"}→
      </Link>
      {i18n.language === "ja" && (
        <Link to="/blog/data-race-table-guide" className="drt-guide-link">
          📖 {t("dataTable.guideLink")} →
        </Link>
      )}
    </div>
  );
}

// 行の名前の下の期間・出所の札（plan.md §14、オーナー 2026-11-30、G1 束6 ④）。
// 表の下の長い注記（出所と期間を1段落に並べていた）の代わり。期間はコードと SQL で確かめた値:
// 調子は今と約90日前の全国勝率の差（raceQueries.js）、ST安定度・決まり手型は過去90日、
// 回収率は過去180日（docs/db-migration/029_race_analysis_rpc.sql）。既に札（row.note）を持つ行は替えない。
// モーターは広い画面の名に「（過去90日）」があるので、短い名に切り替わる幅だけ出す
const PERIOD_NOTES = {
  // 公式の3行の窓（全国は直近6か月、当地は前々年の1月から）と「走数は載らない」は札でなく「?」へ（plan.md §14、
  // 出典 docs/knowledge/data-definitions.md の official-data-spec 12/12。M2 タブの外）
  winRate: { key: "dataTable.periodOfficial", hintKey: "winRateOfficial" },
  // 当地の下の差の読み方は、この表だけの当地の「?」へ（一覧カードの出走表は差を出さない）
  localWinRate: { key: "dataTable.periodOfficial", hintKey: "localWinRateOfficial" },
  twoRate: { key: "dataTable.periodOfficial", hintKey: "twoRateOfficial" },
  motor: { key: "dataTable.periodPast90", narrowOnly: true },
  form: { key: "dataTable.periodWinRateDiff" },
  st: { key: "dataTable.periodPast90" },
  technique: { key: "dataTable.periodPast90" },
  returnRate: { key: "dataTable.periodPast180" },
};

function withPeriodNote(t, row) {
  const period = PERIOD_NOTES[row.key];
  if (!period || row.note) return row;
  return {
    ...row,
    note: t(period.key),
    noteNarrowOnly: period.narrowOnly,
    hintKey: period.hintKey ?? row.hintKey,
  };
}

function LabelNote({ row }) {
  return (
    <span
      className={`drt-label-note${row.wrapNote ? " drt-label-note--wrap" : ""}${row.noteNarrowOnly ? " drt-label-note--narrow" : ""}`}
    >
      {row.note}
      {/* 値の下の差の読み方（意味づけ。想定コース1着率の全国との差）。同じ注記の中で改行して出す */}
      {row.noteDiff && (
        <>
          <br />
          {row.noteDiff}
        </>
      )}
    </span>
  );
}

// 「逃げ率・逃がし率」は「・」の後で折る。WebKit は keep-all で「・」の後も折らず、1号艇の値に重なった
const breakAfterDot = (label) =>
  (String(label).match(/[^・]*・|[^・]+$/g) ?? []).map((part, i) => (
    <span key={i}>
      {i > 0 && <wbr />}
      {part}
    </span>
  ));

function RowLabel({ row, deepLink }) {
  const hintInNote = Boolean(row.note) && !row.noteNarrowOnly && !row.wrapNote;
  const hint = (
    <TermHintButton
      termKey={row.hintKey ?? row.key}
      values={row.hintValues}
      period={row.hintPeriod}
      explanation={row.hintExplanation}
    />
  );
  return (
    <>
      {row.tab ? (
        <Link
          to={deepLink(row.tab)}
          className="drt-label-link"
          onClick={() =>
            trackEvent("deep_link_click", {
              tab: row.tab,
              link_source: "data_race_table",
            })
          }
        >
          <span className="drt-label-full">{row.label}</span>
          <span className="drt-label-short">{breakAfterDot(row.shortLabel)}</span>
          <span className="drt-link-arrow">›</span>
        </Link>
      ) : (
        <>
          <span className="drt-label-full">{row.label}</span>
          <span className="drt-label-short">{breakAfterDot(row.shortLabel)}</span>
        </>
      )}
      {!hintInNote && hint}
      {row.note && !hintInNote && <LabelNote row={row} />}
      {/* 札のある行は「?」を札の後ろに置き、名・札＋「?」の2段に収める（visual-designer、G1 束6 ④）。
          札の字（.drt-label-note）に「?」を混ぜないよう兄弟に置く。長い札（想定コース1着率）と
          狭い幅だけの札（モーター）は「?」を名の後ろのまま（幅で「?」の場所を替えると DOM に2つ並ぶ） */}
      {hintInNote && (
        <span className="drt-label-sub">
          <LabelNote row={row} />
          {hint}
        </span>
      )}
      {row.aside}
    </>
  );
}

/**
 * 取得失敗を「—」の羅列（データなし）に化けさせない帯（BOA-359）。想定コース1着率（直近3期）の失敗（BOA-1296 /code-review）は、
 * その行を出すときだけ（出さない値の失敗を見せない。/my のスタート）
 */
function FetchErrorBands({ analysis, courseStats, shown }) {
  const { t } = useTranslation();
  const showCourse = courseStats.status === "error" && shown.some((row) => row.key === "expectedCourseWinRate");
  return (
    <>
      {analysis.hasFailure && <InlineFetchError onRetry={analysis.reload} />}
      {showCourse && <InlineFetchError message={t("wakuInfo.sixBoat.fetchError")} onRetry={courseStats.reload} />}
    </>
  );
}

// 表の見出し。出所の区別・金の枠の意味・行の操作は「?」の中へ（plan.md §14、G1 束6 ④）
function TableTitle({ loading }) {
  const { t } = useTranslation();
  return (
    <h3 className="drt-title">
      📋 {t("dataTable.title")}
      <TermHintButton termKey="dataRaceTable" />
      {loading && <span className="drt-loading-chip">{t("dataTable.loading")}</span>}
    </h3>
  );
}

/**
 * mine: /my の部品「出走表」（src/components/my）。見出し・案内のリンクを出さず（部品の枠が見出しを持つ）、
 * rowsFor で行を絞り・飾る（選んだ行・1〜3位の色）。レース詳細は渡さないので今のまま
 */
function DataRaceTable({ raceId, prediction, venueCode, mine = false, rowsFor = (rows) => rows }) {
  const { t } = useTranslation();
  // 選んだ艇（?boat=）はほかのタブと同じ URL の値（BOA-492、オーナー 2026-11-23 承認の5）
  const { focusedBoat, handleFocusBoat } = useRaceUrlState();
  const analysis = useRaceAnalysisData(raceId, { venueCode });
  // 級別の後ろの F・L バッジ。基本情報タブの勝率バー・ST考察カードと同じ出所
  // （race_entries.f_count / l_count）と「今節」の判定を使う。以前はこの表にだけ出ず、
  // 同じ選手の F 持ちが表の側では分からなかった（BOA-638）
  const flyingRowByBoat = useRaceEntryFlyingRows(raceId);
  const currentMeetFlyingBoats = useCurrentMeetFlyingBoats(raceId);
  // イン屋の札（出走6艇と同じ取得。このレースより前の走で判定）
  const inyaIds = useInyaRacerIds(prediction?.allPlayers ?? [], raceId);

  // 当地勝率の下の「全国との差」（意味づけ）はこの表だけに出す。一覧カードの出走表は同じ行定義を使うので、
  // 各艇の選手に印を持たせて行へ渡す（行の文脈を増やさない）
  const players = [...(prediction?.allPlayers ?? [])]
    .sort((a, b) => a.number - b.number)
    .map((p) => ({ ...p, showLocalDiff: true, hideMotorNo: mine }));
  // 想定コース1着率の行は枠別情報タブの6艇の表と同じフック・同じ行から取る（BOA-1296）
  const courseStats = useSixBoatCourseStats({
    raceDate: raceId?.slice(0, 10),
    venueCode,
    players,
  });
  const recordsByRacer = useRacerRunRecords(
    players.map((p) => p.racerId),
    raceId,
  );
  const nigashiBaseline = useNigashiBaseline();
  const alertBoats = useOuterAlertBoats(raceId);
  const popularity = usePopularityRows({ players, raceId, mine });
  if (players.length === 0) return null;

  const deepLink = (tab) =>
    venueCode && raceId
      ? `/winning-technique?venue_code=${venueCode}&race_id=${raceId}&tab=${tab}`
      : `/winning-technique?tab=${tab}`;

  const rows = buildBasicIndicatorRows({
    t,
    players,
    analysis,
    courseStats,
    pending: analysis.pending,
    gradeBadge: (p) => (
      <RaceGradeAdornment
        grade={p.grade} racerId={p.racerId}
        inya={Boolean(p.racerId) && inyaIds.has(`${raceId}:${p.racerId}`)}
        flyingRow={flyingRowByBoat?.get(p.number)}
        currentMeet={currentMeetFlyingBoats.has(p.number)}
      />
    ),
  })
    // 決まり手型の行は、1コースの逃げ率と2コースの逃がし率の2行に替える（オーナー 2026-12-15）
    .flatMap((row) =>
      row.key === "technique"
        ? buildNigeRows({
            t,
            players,
            recordsByRacer,
            baseline: nigashiBaseline,
            raceDate: raceId?.slice(0, 10),
          })
        : [row],
    )
    .map((row) => withPeriodNote(t, row))
    // F の札が出る行。読めていない時は「F が無い」と読まれないように見出しに添える
    .map((row) => (row.key === "winRate" ? { ...row, aside: <FlyingRowsOff raceId={raceId} /> } : row));
  // /my の出走表にはボートの行を出さない（依頼の範囲はレース詳細と一覧のカード）
  const shown = [...rowsFor(mine ? rows.filter((row) => row.key !== "boat") : rows), ...popularity.rows];

  return (
    <div className="data-race-table" id={mine ? undefined : "data-race-table"}>
      {!mine && <TableTitle loading={analysis.loading} />}

      <FetchErrorBands analysis={analysis} courseStats={courseStats} shown={shown} />

      <div className="flying-rows-missing-slot">
        <FlyingRowsMissing raceId={raceId} />
      </div>

      <div className="drt-table-wrapper" ref={stickyTableHead}>
        <BoatCompareTable
          players={players}
          rows={shown}
          renderLabel={(row) => <RowLabel row={row} deepLink={deepLink} />}
          renderName={(p) => <NameHeader p={p} alert={alertBoats.includes(p.number)} />}
          selectedBoat={focusedBoat}
          onSelectBoat={handleFocusBoat}
        />
      </div>

      {popularity.band}
      {/* 画面に残すのは「結果を保証しない」の断りだけ。期間・出所は行の札、当地の差の読み方は当地の行の「?」 */}
      <p className="drt-note">{t("dataTable.tableDisclaimer")}</p>
      {!mine && <GuideLinks deepLink={deepLink} />}
    </div>
  );
}

export default DataRaceTable;
