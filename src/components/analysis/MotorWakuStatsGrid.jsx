import { useState } from "react";
import { exhibitionSparklineY } from "../../utils/chartDomain";
import { useTranslation } from "react-i18next";
import { SMALL_SAMPLE_THRESHOLD } from "../../pure/basicInfoStats.js";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton.jsx";
import { useHorizontalScrollHint } from "../../hooks/useHorizontalScrollHint";
import { formatGenerationDate } from "../../utils/motorGeneration";
import { formatRateOrCount } from "../../utils/smallSampleRate";
import "./MotorConditionChart.css";
import HorizontalScrollButtons from "../common/HorizontalScrollButtons";
import "./MotorWakuStatsGrid.css";

/**
 * MotorWakuStatsGrid - モーター単体の枠番（進入コース）別成績・展示タイム推移
 * （BOA-301 FR-2/FR-3）。艇番の色（BOAT_COLORS）は使わず中立色にする
 * （screens.md参照。BOA-257解消後、艇番と進入コースが一致しないケースが
 * 可視化されるため、艇番色と混同させないための判断）。
 *
 * embedded=trueの時は、今日そのレースで割り当てられている艇番
 * （highlightCourse、進入コース確定前のためあくまで艇番＝暫定値）の
 * 行のみを表示し、タップで全6コースに展開する（レース詳細ページの
 * 「モータ情報」タブ向けの凝縮ビュー）。embedded=falseの時は常に全6コース
 * を表示する（分析ツール「モーター調子」タブのフル版向け）
 *
 * 集計期間は現行モーターの世代（使用開始日以降）。generationStartがnullの
 * 会場（使用開始日が不明）は、別モーターの成績を混ぜないよう表を出さない。
 * 使用開始日そのものは画面に出さない（ADR-0067 2026-09-28追記）
 */
function ExhibitionSparkline({ trend }) {
  // 2点だけの直線は「推移」に読めないので、3点未満では出さない（BOA-513）
  if (!trend || trend.length < 3) return null;
  const times = trend.map((t) => t.time);
  const min = Math.min(...times);
  const max = Math.max(...times);
  const width = 80;
  const height = 24;
  const points = times
    .map((t, i) => {
      const x = (i / (times.length - 1)) * width;
      // 展示タイムは速い(小さい)ほど良いため、上に行くほど速いタイムにする
      const y = exhibitionSparklineY(t, min, max, height);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      className="motor-waku-sparkline"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      aria-hidden="true"
    >
      <polyline points={points} fill="none" strokeWidth="1.5" />
    </svg>
  );
}

// 展示平均の母数（展示のあった走だけ）。1着率の走数と違うときだけ出す（M2、同じなら繰り返さない）。「N走中」（オーナー承認 2026-12-11）
function ExhibitionRunsN({ n, raceCount }) {
  const { t } = useTranslation();
  if (n === raceCount) return null;
  return (
    <span className={`motor-waku-n motor-waku-exhibition-n${n < SMALL_SAMPLE_THRESHOLD ? " is-small-sample" : ""}`}>
      {t("analysis.motor.firstPlaceRunsOf", { n })}
    </span>
  );
}

function MotorWakuRow({ row, onSelectCourse, isHighlighted }) {
  const { t } = useTranslation();
  const isSmallSample =
    row.raceCount > 0 && row.raceCount < SMALL_SAMPLE_THRESHOLD;

  return (
    <tr
      className={`motor-waku-row ${isHighlighted ? "motor-waku-row-highlight" : ""}`}
      onClick={() => onSelectCourse(row.course)}
    >
      <td>
        <span className="motor-waku-course-badge">{row.course}</span>
      </td>
      <td className={`rate ${isSmallSample ? "is-small-sample" : ""}`}>
        {/* n が小さいときは率でなく「2/3」で出す（BOA-513、ファン4人のパネル）。
            分数に母数が入っているので、(n=◯) は十分な n のときだけ添える */}
        {row.raceCount > 0 ? (
          <>
            {formatRateOrCount(
              row.winRate,
              row.raceCount,
              SMALL_SAMPLE_THRESHOLD,
            )}
            {!isSmallSample && (
              <span className="motor-waku-n">
                {t("analysis.motor.sampleCount", { n: row.raceCount })}
              </span>
            )}
          </>
        ) : (
          "-"
        )}
      </td>
      <td className={`rate ${isSmallSample ? "is-small-sample" : ""}`}>
        {formatRateOrCount(row.top2Rate, row.raceCount, SMALL_SAMPLE_THRESHOLD)}
      </td>
      <td className={`rate ${isSmallSample ? "is-small-sample" : ""}`}>
        {formatRateOrCount(row.top3Rate, row.raceCount, SMALL_SAMPLE_THRESHOLD)}
      </td>
      <td className="motor-waku-exhibition-cell">
        {row.avgExhibitionTime !== null ? (
          <>
            <span>{row.avgExhibitionTime.toFixed(2)}</span>
            <ExhibitionRunsN n={row.exhibitionTrend?.length ?? 0} raceCount={row.raceCount} />
            <ExhibitionSparkline trend={row.exhibitionTrend} />
          </>
        ) : (
          "-"
        )}
      </td>
    </tr>
  );
}

function MotorWakuStatsFallback({ fetchFailed }) {
  const { t } = useTranslation();
  return (
    <div className="motor-waku-stats-grid">
      <h3 className="selected-motor-heading">
        {t("analysis.motor.wakuStatsHeading")}
      </h3>
      {fetchFailed ? (
        <InlineFetchError />
      ) : (
        <div className="empty-state">
          {t("analysis.motor.wakuStatsUnknownGeneration")}
        </div>
      )}
    </div>
  );
}

function pickVisibleRows(rows, highlightCourse, embedded, expanded) {
  const highlightedRow = rows.find((r) => r.course === highlightCourse);
  return embedded && !expanded && highlightedRow ? [highlightedRow] : rows;
}

function MotorWakuTableBlock({
  visibleRows,
  highlightCourse,
  onSelectCourse,
  scroll,
}) {
  const { t } = useTranslation();
  const {
    ref: scrollRef,
    hasMore: scrollHasMore,
    hasLess: scrollHasLess,
    update: updateScroll,
    scrollRight,
    scrollLeft,
  } = scroll;
  return (
    <div
      className={`table-wrapper mwsg-hint hscroll-hint${scrollHasMore ? " has-more" : ""}`}
    >
      {/* 右へ送るとコースの列が消えて、ボタンでは戻れなかった。コースの列を固定し、
          「‹」も出す（BOA-699・BOA-704） */}
      <HorizontalScrollButtons
        hasMore={scrollHasMore}
        hasLess={scrollHasLess}
        onMore={scrollRight}
        onLess={scrollLeft}
      />
      <div className="table-scroll" ref={scrollRef} onScroll={updateScroll}>
        <table className="motor-ranking-table motor-waku-table mwsg-table">
          <thead>
            <tr>
              <th>{t("analysis.motor.courseHeader")}</th>
              <th>{t("analysis.motor.firstPlaceRateHeader")}</th>
              {/* セルに「%」が付くので、見出しは1着率と同じく (%) を付けない（BOA-513） */}
              <th>{t("analysis.motor.legend2")}</th>
              <th>{t("analysis.motor.legend3")}</th>
              <th>{t("analysis.motor.exhibitionTrendHeader")}</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <MotorWakuRow
                key={row.course}
                row={row}
                onSelectCourse={onSelectCourse}
                isHighlighted={row.course === highlightCourse}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MotorWakuStatsGrid({
  rows,
  generationStart,
  fetchFailed,
  embedded,
  highlightCourse,
  onSelectCourse,
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(!embedded);
  // 375px では3連率・展示タイム推移の列が右に切れる。切れていることに気づけるよう、
  // モータ情報の一覧表と同じ横スクロールの目印を付ける（BOA-513）
  const scroll = useHorizontalScrollHint([rows?.length, expanded]);

  if (!rows || rows.length === 0) return null;

  if (fetchFailed || generationStart === null) {
    return <MotorWakuStatsFallback fetchFailed={fetchFailed} />;
  }

  const visibleRows = pickVisibleRows(
    rows,
    highlightCourse,
    embedded,
    expanded,
  );

  return (
    <div className="motor-waku-stats-grid">
      {/* 期間は札で残し、日付と除いた物は「?」の頭へ（案B、オーナー 2026-11-30）。見出しの文字は変えない（BOA-751 の検査が一致を見る） */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline" }}>
        <h3 className="selected-motor-heading">
          {t("analysis.motor.wakuStatsHeading")}
        </h3>
        <span className="period-tag">
          {t("analysis.motor.periodSinceGenerationShort", {
            date: formatGenerationDate(generationStart, { short: true }),
          })}
        </span>
        <TermHintButton
          termKey="motorWakuStats"
          period={t("analysis.motor.periodSinceGeneration", {
            date: formatGenerationDate(generationStart),
          })}
        />
      </div>
      <p className="table-note">
        {t("analysis.motor.wakuStatsWindowNote", { n: SMALL_SAMPLE_THRESHOLD })}
      </p>
      <MotorWakuTableBlock
        visibleRows={visibleRows}
        highlightCourse={highlightCourse}
        onSelectCourse={onSelectCourse}
        scroll={scroll}
      />
      {embedded && !expanded && (
        <button
          type="button"
          className="motor-waku-expand-btn"
          onClick={() => setExpanded(true)}
        >
          {t("analysis.motor.wakuStatsExpand")}
        </button>
      )}
      <p className="table-note">
        {t("analysis.motor.wakuStatsNoteShort")}
        <TermHintButton
          termKey="motorWakuStatsNote"
          explanation={t("analysis.motor.wakuStatsNote").replace(/^💡\s*/u, "")}
        />
      </p>
    </div>
  );
}

export default MotorWakuStatsGrid;
