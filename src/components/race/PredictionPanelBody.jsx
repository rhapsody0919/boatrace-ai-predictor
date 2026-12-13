/**
 * PredictionPanel の本体の描画（バナー・タブ・分析ツール・AI用コピー・共有・ガイドリンク）
 */
import {
  RACE_TAB_PARAM,
  RACE_SONAR_PARAM,
  resolveInitialRaceTab,
} from "../../utils/raceUrlState";
import { isAnalogyFinderEnabled } from "../../config/featureFlags";
import AssistEntryRow from "./assist/AssistEntryRow";
import AiCopyBanner from "./AiCopyBanner";
import AiCopyButton, { AiCopyResultButton } from "./AiCopyButton";
import { AI_COPY_ANCHOR_ID } from "./RaceDetailHeading.jsx";
import Toast from "../Toast";
import RaceTabs from "./RaceTabs";
import { OfficialLinkBanner, StatusBanner } from "./PredictionPanelBanners";
import { ShareSection, VenueGuideLink } from "./PredictionPanelShare";
import PredictionPanelAnalysisTools from "./PredictionPanelAnalysisTools";
import { useMinWidth } from "../../hooks/useMinWidth";

// ページ末尾のボタン（結果の前だけ）と、コピーの結果のトースト（結果つきでコピーも使う）
function AiCopyFooter({ c }) {
  const { aiCopyToast } = c;
  return (
    <>
      {c.showAiCopy && (
        <AiCopyButton
          variant="inline"
          raceId={c.analysisRaceId}
          prediction={c.prediction}
          race={c.selectedRace}
          venueCode={c.venueCode}
          promptType={c.aiCopyPromptType}
          onCopy={c.handleAiCopy}
        />
      )}
      <Toast
        message={aiCopyToast.message}
        type={aiCopyToast.type}
        visible={aiCopyToast.visible}
        action={aiCopyToast.action}
        onClose={c.hideAiCopyToast}
        onHold={c.holdAiCopyToast}
        onRelease={c.releaseAiCopyToast}
        closeLabel={c.t("aiCopy.toastClose")}
      />
    </>
  );
}

// 公式サイトのリンクと AI用にコピー（結果の前は帯、結果の後は「結果つきでコピー」）
function PanelLinks({ c, showAiCopyResult }) {
  const { analysisRaceId, venueCode } = c;
  return (
    <>
      <OfficialLinkBanner officialUrl={c.officialUrl} t={c.t} />

      {/* 見出しの「AI用にコピー ↓」が動かす先（スマホ）。着いたらフォーカスを受ける */}
      <div id={AI_COPY_ANCHOR_ID} className="race-ai-copy-anchor" tabIndex={-1}>

        {/* AI用にコピー（BOA-194）: 結果未確定・中止でないレースのみ、外部AIツールで独自分析したいユーザー向け */}
        {c.showAiCopy && (
          <AiCopyBanner
            raceId={analysisRaceId}
            prediction={c.prediction}
            race={c.selectedRace}
            venueCode={venueCode}
            promptType={c.aiCopyPromptType}
            onPromptTypeChange={c.setAiCopyPromptType}
            onCopy={c.handleAiCopy}
          />
        )}

        {/* 結果が確定した（中止でない）レースでは、帯の代わりに「結果つきでコピー」（G1 作り直し 5/5） */}
        {showAiCopyResult && (
          <AiCopyResultButton
            raceId={analysisRaceId}
            prediction={c.prediction}
            race={c.selectedRace}
            venueCode={venueCode}
            onCopy={c.handleAiCopy}
          />
        )}
      </div>
    </>
  );
}

export default function PredictionPanelBody({ c }) {
  const { analysisRaceId, venueCode, searchParams } = c;
  const showAiCopyResult = c.isFinished && !c.isCancelled;
  // 768px 以下は公式サイトのリンクと AI用にコピーをタブの下へ回し、最初の画面にタブを入れる
  // （11/24 の点検 P2「出走表までの約1000px にデータが無い」、オーナー承認 2026-12-10）
  const linksBelowTabs = !useMinWidth(769);
  const links = <PanelLinks c={c} showAiCopyResult={showAiCopyResult} />;
  return (
    <>
      {!linksBelowTabs && links}

      <StatusBanner
        isCancelled={c.isCancelled}
        isAwaitingResult={c.isAwaitingResult}
        t={c.t}
      />

      {/* レース詳細ページのタブ構成。並び順の根拠は PredictionPanelTabs.jsx 冒頭のコメント参照 */}
      {/* タブ列のすぐ上の思考アシストの入口（BOA-832） */}
      {venueCode && analysisRaceId && (
        <AssistEntryRow raceId={analysisRaceId} />
      )}
      {venueCode && analysisRaceId && (
        <RaceTabs
          key={analysisRaceId}
          defaultTabId={c.defaultMainTab}
          initialTabId={resolveInitialRaceTab(
            searchParams.get(RACE_TAB_PARAM),
            searchParams.get(RACE_SONAR_PARAM),
            isAnalogyFinderEnabled(),
          )}
          requestedTab={c.tabRequest}
          onActiveTabChange={(tabId) => {
            c.setActiveMainTab(tabId);
            // 既定のタブではクエリを付けない（素の /race/:raceId を保つ）
            c.setRaceParam(
              RACE_TAB_PARAM,
              tabId === c.defaultMainTab ? null : tabId,
            );
          }}
          tabs={c.tabs}
        />
      )}

      {linksBelowTabs && links}

      {c.showPreRaceAnalysisTools && (
        <PredictionPanelAnalysisTools
          analysisRaceId={analysisRaceId}
          prediction={c.prediction}
          venueCode={venueCode}
          t={c.t}
          race={c.selectedRace?.rawData}
          onOpenMeetTab={() =>
            c.setTabRequest((r) => ({ id: "meet", seq: (r?.seq ?? 0) + 1 }))
          }
        />
      )}

      {(c.showAiCopy || showAiCopyResult) && <AiCopyFooter c={c} />}

      <ShareSection
        shareTitle={c.shareTitle}
        pathname={c.pathname}
        search={c.search}
        analysisRaceId={analysisRaceId}
        isFinished={c.isFinished}
      />

      <VenueGuideLink venueCode={venueCode} venueName={c.venueName} t={c.t} />
    </>
  );
}
