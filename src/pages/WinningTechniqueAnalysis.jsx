import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import AnalysisTabs from "../components/analysis/AnalysisTabs";
import { TAB_GROUPS } from "../components/analysis/analysisTabGroups";
import { useLocation, useNavigate, Link } from "react-router-dom";
import Header from "../components/Header";
import Footer from "../components/Footer";
import { useSocialMeta } from "../hooks/useSocialMeta";
import { localizePath, getLanguage } from "../config/languages";
import WinningTechniqueTab from "../components/analysis/WinningTechniqueAllVenues";
import {
  MotorConditionChart,
  RacerFormChart,
  OutcomeDistributionTable,
  StPredictabilityChart,
  TopStartChart,
  LosingTechniqueChart,
  NigeOutcomeChart,
  ExhibitionTimeTopChart,
  ExhibitionTimeTrendChart,
  RacerTechniqueProfileChart,
  RacerFormRankingChart,
  RacerBoatReturnRateChart,
  AttackDefenseAnalysis,
  VenueRankingChart,
  VenueGradeMatrix,
  InCautionAccuracyChart,
  VenueMotorRanking,
  WeatherInEscapeChart,
} from "../components/analysis";
// 全国・全場の表（候補④、docs/design/wt-all-venues-board/spec.md）
import AllVenuesBoard from "../components/analysis/AllVenuesBoard";
import "./OutcomeDistribution.css";
import "./WinningTechniqueAnalysis.css";

// タブの一覧の正本は TAB_GROUPS（組の順）。組に入れ忘れたタブがボタンに出なくなるのを防ぐ
const TAB_KEYS = TAB_GROUPS.flatMap((group) => group.tabs);
// 外したタブの古い URL（ブログ・ブックマーク）は、同じ組（レース）の先頭へ移す
// （出走表データのタブは不要、オーナー 2026-12-16）
const RETIRED_TABS = { racecard: "attackdefense" };


// 詳しい解説記事（ja専用ブログのため、非ja言語では該当info-cardごと非表示にする）
const BLOG_LINKS = {
  technique: "/blog/winning-technique-analysis-guide",
  motor: "/blog/motor-condition-guide",
  racer: "/blog/racer-form-guide",
  st: "/blog/st-timing-gap-guide",
  topstart: "/blog/top-start-guide",
  losing: "/blog/losing-technique-guide",
  nige: "/blog/nige-outcome-guide",
  extime: "/blog/exhibition-time-top-guide",
  extrend: "/blog/exhibition-time-trend-guide",
  techprofile: "/blog/racer-technique-profile-guide",
  formranking: "/blog/racer-form-ranking-guide",
  returnrate: "/blog/racer-boat-return-rate-guide",
};

const SITE_URL = "https://www.boat-ai.jp";
const PAGE_PATH = "/winning-technique";


function AnalysisHead({ t, i18n, canonicalUrl, homeUrl }) {
  return (
    <>
      <title>{t("analysisPage.meta.title")}</title>
      <meta name="description" content={t("analysisPage.meta.description")} />
      <meta
        property="og:locale"
        content={getLanguage(i18n.resolvedLanguage).ogLocale}
      />
      <link rel="canonical" href={canonicalUrl} />

      <script type="application/ld+json">
        {JSON.stringify({
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: t("analysisPage.itemListName"),
          description: t("analysisPage.itemListDescription"),
          itemListElement: TAB_KEYS.map((key, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: t(`analysisPage.features.${key}.name`),
            description: t(`analysisPage.features.${key}.description`),
          })),
        })}
      </script>

      <script type="application/ld+json">
        {JSON.stringify({
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            {
              "@type": "ListItem",
              position: 1,
              name: t("analysisPage.breadcrumbHome"),
              item: homeUrl,
            },
            {
              "@type": "ListItem",
              position: 2,
              name: t("analysisPage.itemListName"),
              item: canonicalUrl,
            },
          ],
        })}
      </script>
    </>
  );
}


function TabChartsFirst({
  activeTab,
  initialVenueCode,
  initialRaceId,
  initialMotorNumber,
}) {
  return (
    <>
      {activeTab === "outcome" && (
        <OutcomeDistributionTable
          initialVenueCode={
            initialVenueCode !== null
              ? String(initialVenueCode).padStart(2, "0")
              : null
          }
        />
      )}
      {activeTab === "allvenues" && <AllVenuesBoard initialVenueCode={initialVenueCode} />}
      {activeTab === "technique" && (
        <WinningTechniqueTab initialVenueCode={initialVenueCode} />
      )}
      {activeTab === "motor" && (
        <MotorConditionChart
          // ディープリンク先（venue/race/motor）が変わるたびに内部stateを
          // 作り直す。useVenueRaceSelector等のuseRefベースの初期値適用は
          // マウント時に1回しか効かないため、同一タブ内で別レースの
          // バッジから再度この画面に遷移した場合に古い選択が残ってしまう
          key={`${initialVenueCode}-${initialRaceId}-${initialMotorNumber}`}
          initialVenueCode={initialVenueCode}
          initialRaceId={initialRaceId}
          initialMotorNumber={initialMotorNumber}
        />
      )}
      {activeTab === "motorranking" && (
        <VenueMotorRanking
          key={initialVenueCode ?? "default"}
          initialVenueCode={initialVenueCode}
        />
      )}
      {activeTab === "racer" && (
        <RacerFormChart
          initialVenueCode={initialVenueCode}
          initialRaceId={initialRaceId}
        />
      )}
      {activeTab === "st" && (
        <StPredictabilityChart
          initialVenueCode={initialVenueCode}
          initialRaceId={initialRaceId}
        />
      )}
      {activeTab === "topstart" && (
        <TopStartChart initialVenueCode={initialVenueCode} />
      )}
      {activeTab === "losing" && (
        <LosingTechniqueChart initialVenueCode={initialVenueCode} />
      )}
      {activeTab === "nige" && (
        <NigeOutcomeChart
          initialVenueCode={
            initialVenueCode !== null
              ? String(initialVenueCode).padStart(2, "0")
              : null
          }
        />
      )}
    </>
  );
}

function TabChartsSecond({ activeTab, initialVenueCode, initialRaceId, initialRacerId }) {
  return (
    <>
      {activeTab === "extime" && (
        <ExhibitionTimeTopChart initialVenueCode={initialVenueCode} />
      )}
      {activeTab === "extrend" && (
        <ExhibitionTimeTrendChart
          initialVenueCode={initialVenueCode}
          initialRaceId={initialRaceId}
          initialRacerId={initialRacerId}
        />
      )}
      {activeTab === "techprofile" && (
        <RacerTechniqueProfileChart
          initialVenueCode={initialVenueCode}
          initialRaceId={initialRaceId}
        />
      )}
      {activeTab === "formranking" && <RacerFormRankingChart />}
      {activeTab === "returnrate" && (
        <RacerBoatReturnRateChart
          initialVenueCode={initialVenueCode}
          initialRaceId={initialRaceId}
        />
      )}
      {activeTab === "attackdefense" && (
        <AttackDefenseAnalysis
          initialVenueCode={initialVenueCode}
          initialRaceId={initialRaceId}
        />
      )}
      {activeTab === "venueranking" && <VenueRankingChart />}
      {activeTab === "venuegrade" && <VenueGradeMatrix />}
      {/* BOA-822（機能フラグの側）: 旧イン崩れ指数の実績をイン崩れ注意度の段ごとの実績に。タブのキーは据え置き（?tab=volatility を壊さない） */}
      {activeTab === "volatility" && <InCautionAccuracyChart />}
      {activeTab === "weather" && (
        <WeatherInEscapeChart initialVenueCode={initialVenueCode} />
      )}
    </>
  );
}

function TabInfo({ t, i18n, activeTab }) {
  const info = t(`analysisPage.info.${activeTab}`, {
    returnObjects: true,
  });
  return (
    <div className="wt-info-body">
      <h2>{info.title}</h2>

      <div className="info-card">
        <h3>{t("analysisPage.dataViewHeading")}</h3>
        <p>{info.dataView}</p>
      </div>

      <div className="info-card">
        <h3>{t("analysisPage.tipsHeading")}</h3>
        <ul>
          {[...info.tips, ...(info.tipsAdded ?? [])].map((tip, idx) => (
            <li key={idx}>
              {tip.strong ? (
                <>
                  <strong>{tip.strong}</strong>
                  {tip.text}
                </>
              ) : (
                tip.text
              )}
            </li>
          ))}
        </ul>
      </div>

      {i18n.resolvedLanguage === "ja" &&
        BLOG_LINKS[activeTab] && (
          <div className="info-card wt-info-article">
            <h3>{t("analysisPage.articleHeading")}</h3>
            <p>
              <Link to={BLOG_LINKS[activeTab]}>
                {info.articleLinkText}
              </Link>
            </p>
          </div>
        )}
    </div>
  );
}

function NoticeCard({ t }) {
  return (
      <div className="info-card wt-info-notice">
        <h3>{t("analysisPage.noticeHeading")}</h3>
        <ul>
          {t("analysisPage.notice.items", { returnObjects: true }).map(
            (item, idx) => (
              <li key={idx}>{item}</li>
            ),
          )}
        </ul>
      </div>
  );
}

function WinningTechniqueAnalysis() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const venueCodeParam = params.get("venue_code");
  const initialVenueCode = venueCodeParam ? parseInt(venueCodeParam, 10) : null;
  const initialRaceId = params.get("race_id");
  const racerParam = params.get("racer_id");
  const initialRacerId = racerParam ? parseInt(racerParam, 10) : null;
  const initialTab = params.get("tab");
  const motorParam = params.get("motor");
  const initialMotorNumber = motorParam ? parseInt(motorParam, 10) : null;

  // 表示中のタブは URL（?tab=）から決める。会場モーターランキングの機番リンク
  // （?tab=motor&...&motor=N、BOA-428）のように、同じページの中のリンクでタブを移れるように。
  // タブを押したときは tab だけを差し替える（ほかのパラメータ＝ディープリンク先の会場・
  // レースは、以前の state 管理のときと同じく、切り替えた先のタブにも引き継ぐ）
  const navigate = useNavigate();
  const retired = Object.hasOwn(RETIRED_TABS, initialTab ?? "");
  const tabParam = retired ? RETIRED_TABS[initialTab] : initialTab;
  const activeTab = TAB_KEYS.includes(tabParam) ? tabParam : "technique";
  useEffect(() => {
    if (!retired) return;
    const next = new URLSearchParams(location.search);
    next.set("tab", RETIRED_TABS[initialTab]);
    navigate({ search: `?${next.toString()}` }, { replace: true });
  }, [retired, initialTab, location.search, navigate]);
  const setActiveTab = (key) => {
    const next = new URLSearchParams(location.search);
    next.set("tab", key);
    // ?view は決まり手タブの中の切り替え。ほかのタブの URL に残すと GA4 の view=all の数が水増しになる
    if (key !== "technique") next.delete("view");
    navigate({ search: `?${next.toString()}` }, { replace: true });
  };

  const canonicalUrl = `${SITE_URL}${localizePath(PAGE_PATH, i18n.resolvedLanguage)}`;
  useSocialMeta({
    title: t("analysisPage.meta.title"),
    description: t("analysisPage.meta.description"),
    url: canonicalUrl,
  });
  const homeUrl = `${SITE_URL}${localizePath("/", i18n.resolvedLanguage)}`;

  return (
    <div className="outcome-distribution-page">
      <AnalysisHead
        t={t}
        i18n={i18n}
        canonicalUrl={canonicalUrl}
        homeUrl={homeUrl}
      />

      <Header />

      <main className="content">
        <div className="container">
          <div className="page-header">
            <h1>{t("analysisPage.h1")}</h1>
            <p className="page-subtitle">{t("analysisPage.subtitle")}</p>
          </div>

          <AnalysisTabs
            t={t}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
          />

          <TabChartsFirst
            activeTab={activeTab}
            initialVenueCode={initialVenueCode}
            initialRaceId={initialRaceId}
            initialMotorNumber={initialMotorNumber}
          />
          <TabChartsSecond
            activeTab={activeTab}
            initialVenueCode={initialVenueCode}
            initialRaceId={initialRaceId}
            initialRacerId={initialRacerId}
          />

          <section className="info-section wt-info-section">
            {/* BOA-822（機能フラグの側）: 旧指数の説明は出さない。注意度の中身は InCautionAccuracyChart の中に書く */}
            {TAB_KEYS.includes(activeTab) &&
              activeTab !== "volatility" && (
                <TabInfo t={t} i18n={i18n} activeTab={activeTab} />
              )}

            <NoticeCard t={t} />
          </section>
        </div>
      </main>

      <Footer
        copyrightText={t("analysisPage.footerText", {
          year: new Date().getFullYear(),
        })}
      />
    </div>
  );
}

export default WinningTechniqueAnalysis;
