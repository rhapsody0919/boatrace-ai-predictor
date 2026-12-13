/**
 * レース詳細の節の名の行（グレードの札・節タイトル）と見出し（会場・R・段階の札・締切）。
 * RaceDetailView.jsx から字のまま移した（ファイルの大きさの上限 400行のため、#4655 の後）
 */

import { Link } from "react-router-dom";

import TermHintButton from "./TermHintButton.jsx";
import { RACE_STATUS } from "../../utils/raceStatus";
import { isRaceCancelled } from "../../utils/raceCancellation";
import { getTodayJST } from "../../utils/dateUtils";
import { formatDateLocalized } from "../../utils/formatters";

export function RaceKicker({ gradeConfig, seriesTitle }) {
  return gradeConfig || seriesTitle ? (
    <p className="race-detail-kicker">
      {gradeConfig && (
        // 札と「グレードとは」の「?」を1つの塊にし、「?」が節タイトルの説明に見えないようにする
        // （「?」の無かった7語、オーナー 2026-12-03。ファン評価 P2）
        <span className="race-detail-grade-group">
          <span
            className="race-detail-grade"
            style={{ backgroundColor: gradeConfig.color }}
            translate="no"
          >
            {gradeConfig.label}
          </span>
          <TermHintButton termKey="raceGrade" />
        </span>
      )}
      {seriesTitle && (
        <span
          className="race-detail-kicker__title"
          title={seriesTitle}
          translate="no"
        >
          {seriesTitle}
        </span>
      )}
    </p>
  ) : null;
}

function StageChipView({ stageChip }) {
  return stageChip ? (
    <>
      {" "}
      <span
        className={`race-detail-stage race-detail-stage--${stageChip.variant}`}
        title={stageChip.title}
        translate={stageChip.isOfficial ? "no" : undefined}
      >
        {stageChip.emoji && <span aria-hidden="true">{stageChip.emoji} </span>}
        {stageChip.label}
      </span>
    </>
  ) : null;
}

// AI用にコピーの帯（結果の後は「結果つきでコピー」）へ動かす。包みの要素を足すと PC の帯の横並び（直の子の指定）が崩れるので、
// 帯そのものを探す。上のタブの中身が後から描かれて帯が下へずれたら、もう一度合わせる（2回まで。ファン評価 P2）。
// 動きを減らす設定の人には滑らかに動かさない。読み上げのために、着いた帯へフォーカスを移す
const findAiCopy = () => document.querySelector(".prediction-section :is(.ai-copy-banner, .ai-copy-result)");
function jumpToAiCopy() {
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const go = () => {
    const el = findAiCopy();
    el?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    return el;
  };
  const el = go();
  if (!el) return;
  el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
  for (const ms of [900, 2000]) {
    setTimeout(() => {
      const top = findAiCopy()?.getBoundingClientRect().top;
      if (top !== undefined && (top < 0 || top > window.innerHeight / 2)) go();
    }, ms);
  }
}

export function RaceDetailHeader({
  t,
  i18n,
  venueName,
  parsed,
  stageChip,
  seriesDayLabel,
  isToday,
  status,
  racePrediction,
  date,
  raceListLink,
}) {
  return (
    <header className="page-header">
      <h1>
        🚤 {venueName} {parsed.raceNo}R
        <StageChipView stageChip={stageChip} />
        {seriesDayLabel && (
          <>
            {" "}
            <span className="race-detail-series-day">{seriesDayLabel}</span>
          </>
        )}
        {!isToday && ` (${formatDateLocalized(date, i18n.resolvedLanguage)})`}
        {/* 締切前は締切時刻を見出しにも出す。タブの上に帯と要約を置いたので、下の
            「データ分析結果（締切 …）」が375pxの最初の画面から外れた（BOA-1189 ファン評価2周目 指摘2）。
            本日でないレースも出す: 768px 以下は下の見出しを隠したので、ここが唯一の締切の表示（#4654 の後） */}
        {status === RACE_STATUS.UPCOMING &&
          // 本日でない日は status が時刻で決まらず、結果の無い過去のレースも UPCOMING になる。本日か先の日だけに出す
          (isToday || date > getTodayJST()) &&
          !isRaceCancelled(racePrediction) &&
          racePrediction?.startTime && (
            <>
              {" "}
              <span
                className="race-detail-deadline"
                data-testid="race-detail-deadline"
              >
                {t("section.resultTitleDeadline", {
                  time: racePrediction.startTime,
                })}
              </span>
            </>
          )}
      </h1>
      <div className="race-detail-back-row">
        <Link to={raceListLink} className="back-link">
          {t("raceDetailPage.backToList")}
        </Link>
        {/* スマホは AI用にコピーの帯がタブの中身の下（約2,300px 先）にあるので、1画面目から飛べる入口を置く
            （オーナー承認 2026-12-13。768px 以下だけ、PC は帯がタブの上にあるので CSS で隠す）。中止のレースは帯が無い */}
        {racePrediction && !isRaceCancelled(racePrediction) && (
          <button type="button" className="race-detail-ai-jump" onClick={jumpToAiCopy}>
            {t("raceDetailPage.aiCopyJump")}
            <span aria-hidden="true"> ↓</span>
          </button>
        )}
      </div>
    </header>
  );
}
