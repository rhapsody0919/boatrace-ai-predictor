/**
 * レース詳細の節の名の行（グレードの札・節タイトル）と見出し（会場・R・段階の札・締切）。
 * RaceDetailView.jsx から字のまま移した（ファイルの大きさの上限 400行のため、#4655 の後）
 */

import { useLocation, useParams } from "react-router-dom";
import { MY_DASHBOARD_PUBLIC } from "../../config/featureFlags";
import { parseLangFromPath } from "../../config/languages.js";
import RacePinButton from "../my/RacePinButton.jsx";
import { Link } from "react-router-dom";

import TermHintButton from "./TermHintButton.jsx";
import { isRaceCancelled } from "../../utils/raceCancellation";
import { formatDateLocalized } from "../../utils/formatters";
import { useOuterAlertBoats } from "../../hooks/useOuterAlertBoats";
import { useRaceOfficialLabels } from "../../hooks/useRaceOfficialLabels";
import { OPEN_RACE_TAB_EVENT, RACE_TAB_PARAM } from "../../utils/raceUrlState";
import OuterAlertBadges from "./OuterAlertBadges";
import RaceOfficialLabels from "./RaceOfficialLabels";

export function RaceKicker({ gradeConfig, seriesTitle }) {
  const raceLabels = useRaceOfficialLabels(useParams().raceId);
  return gradeConfig || seriesTitle || raceLabels?.length ? (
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
      {/* 札は後から届く。見出し（h1）に入れると行が増えて表が下がるので、節タイトルが縮むこの行に置く */}
      <RaceOfficialLabels labels={raceLabels} />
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

// 5号艇・6号艇アラートの札。押すと AI予想タブへ（タブは別の部品が持つので、依頼の合図で開く。JS 無しは ?tab= の同じ行き先）
function AlertJump({ raceId }) {
  const boats = useOuterAlertBoats(raceId);
  if (boats.length === 0) return null;
  return (
    <>
      {" "}
      <a
        href={`?${RACE_TAB_PARAM}=aiPrediction`}
        className="race-detail-alert-jump"
        data-testid="race-detail-alert-jump"
        onClick={(e) => {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent(OPEN_RACE_TAB_EVENT, { detail: { id: "aiPrediction" } }));
        }}
      >
        <OuterAlertBadges boats={boats} />
      </a>
    </>
  );
}

export function RaceDetailHeader({
  t,
  raceId,
  i18n,
  venueName,
  parsed,
  stageChip,
  seriesDayLabel,
  isToday,
  racePrediction,
  date,
  raceListLink,
}) {
  // 「＋気になる」は公開の旗が立ち、ja のページの今日のレースだけ（/my は ja だけのページ）
  const { pathname } = useLocation();
  const pinVisible = MY_DASHBOARD_PUBLIC && isToday && parseLangFromPath(pathname).lng === "ja";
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
        <AlertJump raceId={raceId} />
        {!isToday && ` (${formatDateLocalized(date, i18n.resolvedLanguage)})`}
        {/* 締切時刻は、締切の前も後も結果の後も過去の日も、いつも見出しに出す（オーナー 2026-12-15。基本情報タブで締切が分からなかった）。
            タブの上に帯と要約を置いたので、下の「データ分析結果（締切 …）」が375pxの最初の画面から外れ（BOA-1189）、768px 以下は下の見出しを隠した（#4654）ので、
            ここが唯一の締切の表示。中止のレースと、時刻の無いレースだけ出さない */}
        {!isRaceCancelled(racePrediction) &&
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
        {/* 「＋気になる」は戻るの行の右端（条件は上の pinVisible）。タブの上に行を足さず、最初の画面に入る（ファン評価 12/24） */}
        {pinVisible && <span className="race-pin-row"><RacePinButton raceId={raceId} /></span>}
      </div>
    </header>
  );
}
