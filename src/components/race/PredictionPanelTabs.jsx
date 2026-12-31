/**
 * PredictionPanel のタブ定義（RaceTabs に渡す tabs 配列を組む）
 *
 * レース詳細ページのタブ構成（BOA-305〜307/312、並び順はBOA-454）。
 *
 * （下の2段落は BOA-454 の頃の並びの記録。今の並びはその後の「2026-12 の導線の直し」の段落）
 *
 * 並びは「粒度」で揃える。**6艇を横断して見るタブを前に → 選手1人を掘る
 * タブを後ろに → 買い目・結果を最後に**。390pxでは完全に見えるタブが4つ
 * しか無い（実測: 可視334px / 全体613px）ため、先頭4枠に何を置くかが
 * そのまま「開いて最初に何を見るか」になる。以前は
 * 基本情報→AI予想→枠別情報→モータ情報の順で、先頭4つが全部「過去の集計」
 * になっており、当日の情報（今節・直前情報）が両方とも画面外にあった。
 *
 * 狭い「今節」(51px)を3番目に置いたことで、5番目の枠別情報が
 * 288〜366pxと半分見える位置に来る（実測、可視334px）。半分見えているタブ自体が
 * 「右に続く」の手がかりになる（フェードや「›」より強い）。
 *
 * 2026-12 の導線の直し（オーナー 12/1、visual-designer の案）で、タブを2段で全部見せる形にし、並びを
 * 「1日の流れ」の順に変えた: 展示の前から見られる物（基本情報・枠別情報・モーター・今節）→ 類似レース（龍神ソナー）と
 * イン崩れ注意度 → 展示の後（直前情報）→ 締切の前（オッズ）→ 確定の後（結果）。イン崩れ注意度は朝に出走表の
 * 全国勝率から出し、展示の値を使わない（scripts/lib/inCaution.js）ので、直前情報の前に置く。
 * 今節は初日・2日目の朝はまだ走数が無く空に近いので、展示の前の4つの最後に置く（ファン評価、オーナー 2026-12-03）。
 * 上の 390px の可視数の話は1段の横並びだった頃のもの。
 *
 * 会場タブ（オーナー 2026-12-15「会場の特徴は会場タブにまとめる」、案は今節の後）は、展示の前から見られる物の組の末尾に置く。
 * 会場の特徴はその日1回見れば足りる背景なので、毎レース見る枠別情報・モーター・今節を右へ押さない（visual-designer・ファン評価）。
 *
 * タブの統合（枠別情報＋モータ情報など）はしない。8→6にしても334pxに
 * 入るのは4つのままで、可視数が1つも増えないのに、統合後のタブが縦に
 * 長くなる（タブを跨ぐのは1タップだが、縦スクロールは何回もスワイプする）。
 */
import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { RACE_SONAR_PARAM, SONAR_RACE_TAB } from "../../utils/raceUrlState";
import { localizePath } from "../../config/languages";
import {
  isAnalogyFinderEnabled,
  isOuterAlertTabLabelEnabled,
} from "../../config/featureFlags";
import AnalogyFinderSection from "./analogy/AnalogyFinderSection";
import MotorConditionChart from "../analysis/MotorConditionChart";
import RaceMotorRankingLink from "./RaceMotorRankingLink";
import RaceBasicInfoTab from "./RaceBasicInfoTab";
import RaceWakuInfoTab from "./RaceWakuInfoTab";
import RaceMeetTab from "./RaceMeetTab";
import RaceBeforeInfoTab from "./RaceBeforeInfoTab";
import RaceAiPredictionTab from "./RaceAiPredictionTab";
import RaceOddsListTab from "./RaceOddsListTab";
import RaceResult from "./RaceResult";
import VenueTendencyPanel from "./VenueTendencyPanel";
import "./RaceVenueTab.css";
import { prefetchExhibitionChart } from "./partPrefetch";
import { isOuterAlertLiveEnabled } from "../../config/featureFlags";

// 会場ページの部品は会場タブを開いたときだけ読む（レース詳細の最初の読み込みに会場の表・潮・風のデータを載せない）
const VenueDayWaterCard = lazy(() => import("../venue/VenueDayWaterCard"));
const VenueCharacteristicsCard = lazy(() => import("../venue/VenueCharacteristicsCard"));

// 龍神ソナー（BOA-271）。AI予想タブの下から独立したタブにした（2026-10-08 ユーザー決定、
// 承認モック docs/design/analogy-finder/mock/APPROVED.md）。位置は基本情報と AI予想の間。
// 公開は機能フラグで切り替える（隠している間はタブごと出さないので API も呼ばない）
// タブの2行目（小さい字）。括弧は読み上げだけに置き、見える字と読み上げの名前をそろえる（aria-label で上書きしない。
// 括弧の形は言語で違うので訳に持つ）
const subLabel = (c, key) => ({
  text: c.t(key),
  open: c.t("raceTabs.subOpen"),
  close: c.t("raceTabs.subClose"),
});

function sonarTabs(c) {
  if (!isAnalogyFinderEnabled()) return [];
  return [
    {
      id: SONAR_RACE_TAB,
      // 主の名前・読み上げだけの頭（en の Ryujin）・2行目（類似レース）。導線の直し（オーナー 12/1、wording-editor）
      label: c.t("raceTabs.sonarTab"),
      lead: c.t("raceTabs.sonarTabLead"),
      sub: subLabel(c, "raceTabs.sonarSub"),
      content: (
        <AnalogyFinderSection
          key={c.analysisRaceId}
          raceId={c.analysisRaceId}
          players={c.prediction.allPlayers}
          onOpenMeetForm={c.openMeetForm}
          initialTab={c.sonarInitialTab}
        />
      ),
    },
  ];
}

// 日和には無い龍神レーダー独自の差別化要素。6艇横断で読むものでも
// あるため前半に置く
function raceGradeOf(prediction, selectedRace) {
  return (
    prediction?.raceGrade ??
    selectedRace?.rawData?.raceGrade ??
    selectedRace?.raceGrade ??
    null
  );
}

function aiPredictionTab(c) {
  const { prediction, selectedRace } = c;
  const sonarOn = isAnalogyFinderEnabled();
  const openSonar = () =>
    c.setTabRequest((r) => ({
      id: SONAR_RACE_TAB,
      seq: (r?.seq ?? 0) + 1,
    }));
  return {
    id: "aiPrediction",
    // 公開の後はイン崩れ注意度の場所なので「イン崩れ」（2026-11-24 オーナー決定）。id と ?tab=aiPrediction は変えない。
    // 着順の見込みの節（outer-boats-alert FR-4、ja だけ）のタブ名のフラグが有効なら「AI予想」に戻す（モック版15、オーナー承認 2026-12-10）。
    // 中身の公開（isOuterAlertEnabled）とは分けた（featureFlags.js の OUTER_ALERT_TAB_LABEL_PUBLIC）
    // そのレースに見込みの行があるかは見ない（行の取得は節の中。行の無い日の名前は公開の前に決める、ファン評価 12/12 の P2）
    label: c.t(
      isOuterAlertTabLabelEnabled() && c.lang === "ja"
        ? "raceTabs.aiPrediction"
        : "raceTabs.inCaution",
    ),
    // 5号艇・6号艇アラートのあるレースは、タブ名に点を1つ（札は見出しにも。オーナー 12/20）。読み上げの名前は alertDot
    // i18n-allow: ja だけ（c.outerAlertBoats は ja のときだけ入る）
    alertDot: c.outerAlertBoats?.length ? `${isOuterAlertLiveEnabled(c.analysisRaceId) ? "朝の" : ""}${c.outerAlertBoats.join("・")}号艇アラート` : undefined,
    content: (
      <RaceAiPredictionTab
        prediction={prediction}
        venueCode={c.venueCode}
        venueName={c.venueName}
        raceId={c.analysisRaceId}
        raceStartTime={selectedRace?.startTime}
        raceGrade={raceGradeOf(prediction, selectedRace)}
        raceStage={
          prediction?.raceStage ?? selectedRace?.rawData?.raceStage ?? null
        }
        isCancelled={c.isCancelled}
        onOpenSonar={sonarOn ? openSonar : null}
        // イン崩れ注意度のカード（BOA-822）の「類似レース400件で見ると？」は類似レースの副タブで開く。
        // ソナーの節は開いたときに ?sonar= を1回だけ読む（非表示のタブはアンマウントされる）
        onOpenSonarSimilar={
          sonarOn
            ? () => {
                c.setSonarInitialTab("similar");
                c.setRaceParam(RACE_SONAR_PARAM, "similar");
                openSonar();
              }
            : null
        }
      />
    ),
  };
}

// 勝負駆けは「この6人の中で誰が一番欲しがっているか」でしか読めない。
// レースを開いたら最初に見るものなので前半に置く（日和はモータ情報の
// 隣に置いているが、日和に位置を合わせるより粒度で揃える方を採った）
function meetTab(c) {
  return {
    id: "meet",
    label: c.t("raceTabs.meet"),
    content: (
      <RaceMeetTab
        focusedBoat={c.focusedBoat}
        onFocusBoat={c.handleFocusBoat}
        raceId={c.analysisRaceId}
        venueCode={c.venueCode}
        players={c.prediction.allPlayers}
        isCancelled={c.isCancelled}
      />
    ),
  };
}

// 会場の特徴（会場ページ /venue/:code の部品を、そのレースの会場・日で並べる）。レースの一覧・節の帯・今節のモーター・記事は入れない。
// today にレースの日と締切を渡し、コース別の節の「今日の風」の行の印と締切の時刻の潮を出す（会場ページは本日だけ渡す）
function venueTab(c) {
  const date = c.analysisRaceId?.slice(0, 10) ?? null;
  const startTime = c.selectedRace?.startTime;
  return {
    id: "venue",
    label: c.t("raceTabs.venue"),
    content: (
      <div className="race-venue-tab" data-testid="race-venue-tab">
        {/* 頭の見出しと会場ページへの入口を1つ（下の文字のリンクは置かない。ページ共通の攻略ガイドのカードと重なる、visual-designer） */}
        <div className="race-venue-tab__head">
          <h2 className="race-venue-tab__title">
            {c.t("raceVenueTab.title", { venue: c.t(`venues.${c.venueCode}`) })}
          </h2>
          <Link className="race-venue-tab__page" to={localizePath(`/venue/${c.venueCode}`, c.lang)}>
            {c.t("raceVenueTab.pageLink")}
          </Link>
        </div>
        <Suspense fallback={null}>
          {date && <VenueDayWaterCard venueCode={c.venueCode} date={date} />}
          <VenueTendencyPanel venueCode={c.venueCode} raceId={c.analysisRaceId} />
          {/* 「艇番で見ると（過去90日）」は出さない（上の枠番別傾向と同じ90日・枠番×決まり手が2回出る。ファン評価・visual-designer） */}
          <VenueCharacteristicsCard
            venueCode={c.venueCode}
            today={date ? { date, startClocks: startTime ? [startTime] : [] } : null}
            showDetails={false}
          />
        </Suspense>
      </div>
    ),
  };
}

// 展示タイムは締切前に最も判断へ効く。レースの状況（朝は未確定、
// 直前で埋まる）で並びを動かすと位置が覚えられなくなるため、
// 順番は固定したまま4番目に置く
function beforeInfoTab(c) {
  const { prediction, selectedRace } = c;
  return {
    id: "beforeInfo",
    prefetch: prefetchExhibitionChart,
    label: c.t("raceTabs.beforeInfo"),
    sub: subLabel(c, "raceTabs.beforeInfoSub"),
    content: (
      <RaceBeforeInfoTab
        focusedBoat={c.focusedBoat}
        onFocusBoat={c.handleFocusBoat}
        raceId={c.analysisRaceId}
        venueCode={c.venueCode}
        players={prediction.allPlayers}
        weather={prediction.weather}
        raceGrade={
          selectedRace?.rawData?.raceGrade ?? selectedRace?.raceGrade ?? null
        }
        isFinished={c.isFinished}
      />
    ),
  };
}

// 結果タブは決着後にしか中身が無い。未確定レースでは
// 「まだ確定していません」という空タブを出すだけで、押した人にとっては
// 何も得るものが無いうえ、狭いタブバーの枠を1つ占める。確定したら
// 現れ、そのまま既定タブになる（defaultTabId）
function resultTabs(c) {
  if (!c.isFinished) return [];
  return [
    {
      id: "result",
      label: c.t("raceTabs.result"),
      content: (
        <RaceResult
          prediction={c.prediction}
          raceId={c.analysisRaceId}
          raceStartTime={c.selectedRace?.startTime}
        />
      ),
    },
  ];
}

// ここから下は「艇を1つ選んで掘る」タブ
function deepDiveTabs(c) {
  return [
    {
      id: "waku",
      label: c.t("raceTabs.waku"),
      content: (
        <RaceWakuInfoTab
          focusedBoat={c.focusedBoat}
          onFocusBoat={c.handleFocusBoat}
          venueCode={c.venueCode}
          players={c.prediction.allPlayers}
          raceId={c.analysisRaceId}
          sixBoatPeriod={c.sixBoatPeriod}
          onSixBoatPeriodChange={c.setSixBoatPeriod}
        />
      ),
    },
    {
      id: "motor",
      label: c.t("raceTabs.motor"),
      content: (
        <>
          <MotorConditionChart
            embedded
            initialVenueCode={c.venueCode}
            initialRaceId={c.analysisRaceId}
            focusedBoat={c.focusedBoat}
            onFocusBoat={c.handleFocusBoat}
          />
          {/* この会場の全モーターのランキングへの案内の1行（モーターの話はこのタブにまとめる。取りまとめ 2026-12-15） */}
          <RaceMotorRankingLink venueCode={c.venueCode} />
        </>
      ),
    },
    {
      id: "oddsList",
      label: c.t("raceTabs.oddsList"),
      content: (
        <RaceOddsListTab
          raceId={c.analysisRaceId}
          raceStartTime={c.selectedRace?.startTime}
          players={c.prediction.allPlayers}
        />
      ),
    },
  ];
}

export function buildMainTabs(c) {
  const [waku, motor, oddsList] = deepDiveTabs(c);
  return [
    {
      id: "basic",
      label: c.t("raceTabs.basic"),
      content: (
        <RaceBasicInfoTab
          focusedBoat={c.focusedBoat}
          onFocusBoat={c.handleFocusBoat}
          raceId={c.analysisRaceId}
          venueCode={c.venueCode}
          players={c.prediction.allPlayers}
        />
      ),
    },
    waku,
    motor,
    meetTab(c),
    venueTab(c),
    ...sonarTabs(c),
    aiPredictionTab(c),
    beforeInfoTab(c),
    oddsList,
    // 結果タブは oddsList の後ろ（末尾）
    ...resultTabs(c),
  ];
}
