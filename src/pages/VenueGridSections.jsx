import GrandPrixTopBanner from "../components/meet/GrandPrixTopBanner";
import { Link } from "react-router-dom";
import Footer from "../components/Footer";
import UpdateStatus from "../components/UpdateStatus";
import IntroBanner from "../components/IntroBanner";
import FavoriteRunsSection from "../components/favorites/FavoriteRunsSection";
import { useFavorites } from "../hooks/useFavorites";
import { useMinWidth } from "../hooks/useMinWidth";
import FirstVisitGuideCard from "../components/FirstVisitGuideCard";
import UpcomingDeadlineRaces from "../components/UpcomingDeadlineRaces";
import {
  VenueGrid,
  VenueGridSkeleton,
  TodaysVolatilityHighlights,
  SgNowBanner,
} from "../components/race";
import DataFetchError from "../components/DataFetchError";
import { FETCH_FAILED_ERROR } from "../hooks/useDatePredictions";
import { getHomeBlogPosts, getLatestPosts } from "../data/blogPosts";
import { getTodayJST } from "../utils/dateUtils";
import DailyShortcuts from "../components/digest/DailyShortcuts";
import HomeCautionEntry from "../components/digest/HomeCautionEntry";
import OuterAlertSection from "../components/digest/OuterAlertSection";
import { isOuterAlertEnabled } from "../config/featureFlags";
import {
  formatDateShortLocalized,
  formatDateLongLocalized,
} from "../utils/formatters";

// 会場の一覧と、その見出し。締切の欄の続きに見えないよう見出しを付ける（G3 の点検 2026-11-26、オーナー承認）
function TitledVenueGrid({ t, localize, venuesData, nowHHMM, nextOpenDates }) {
  return (
    <>
      <h3 className="home-venue-grid-title">{t("venueGrid.title")}</h3>
      <VenueGrid
        venuesData={venuesData}
        getVenueLink={(code) => localize(`/venue/${code}`)}
        nowHHMM={nowHHMM}
        nextOpenDates={nextOpenDates}
      />
    </>
  );
}

// 会場の一覧の場所（読み込み中は骨組み、失敗はエラー、取れたら見出しつきの一覧）
function BoardVenueGrid({ t, localize, venuesData, nowHHMM, nextOpenDates, loading, error }) {
  return loading ? (
    <VenueGridSkeleton />
  ) : error ? (
    /* 取得に失敗したら会場グリッドを出さない。出すと venuesData が空のため
       24会場すべてが「本日開催なし」になり、エラー表示と矛盾する（BOA-668）。
       「本日開催なし」は取得に成功して0件だったときだけ出す */
    <DataFetchError
      detail={error === FETCH_FAILED_ERROR ? null : error}
    />
  ) : (
    <TitledVenueGrid
      {...{ t, localize, venuesData, nowHHMM, nextOpenDates }}
    />
  );
}

// AI予想の3節（ja だけ）は会場の一覧の後（オーナー 2026-12-25、案A）。[案内の前, 案内の後] のどちらか一方に返す。
// PC は右の列の案内を DOM で先に置き、Tab・読み上げの順を「一覧 → 右の列 → AI」にする。key で同じ要素のまま移す（取り直さない）
function useHomeAiSlots(language) {
  const pc = useMinWidth(1200);
  const ai = isOuterAlertEnabled() && language === "ja" && <OuterAlertSection key="ai" compact />;
  return pc ? [null, ai] : [ai, null];
}

// 会場の一覧と案内の包み
function HomeTodayBoard({
  t,
  i18n,
  localize,
  nowHHMM,
  isFirstVisit,
  venuesData,
  loading,
  error,
  nextOpenDates,
}) {
  const { racers, venues: favVenues } = useFavorites();
  const hasFavorites = racers.length > 0 || favVenues.length > 0;
  const venueGridReady = !loading && !error;
  const [aiBeforeGuide, aiAfterGuide] = useHomeAiSlots(i18n.language);
  // ☆の選手の今日の出走（GS04-6〜8）。出走の行は予測の応答を自分で読む
  // （venuesData は racerId を持たない）。venuesData は代わりの表示
  // （☆の会場・今日の SG・G1）だけに使う
  const favoriteRuns = (
    <FavoriteRunsSection
      nextOpenDates={nextOpenDates}
      venuesData={venuesData}
      nowHHMM={nowHHMM}
    />
  );
  return (
      <div className="home-today-board">
        {/* 1200px 以上で、左＝会場の一覧・右＝案内の列にする包み（VenueGridPage.css）。未満は display: contents */}
        {/* 並びは 締切 → 入口 → 近道 → 会場の一覧 → AI予想 → 案内（オーナー 2026-12-06 の B′。会場の一覧が 375px で
            2203px＝画面2.7枚分の下に在り、広告も入ってスクロールが面倒だった）。CSS の order でなく DOM の順で
            並べ、読み上げ・Tab の順を見た目と合わせる。お気に入りに登録がある人は、その出走を会場の一覧の上に残す */}
        {hasFavorites && venueGridReady && favoriteRuns}

        <BoardVenueGrid {...{ t, localize, venuesData, nowHHMM, nextOpenDates, loading, error }} />

        {aiBeforeGuide}

        {isFirstVisit && i18n.language === "ja" ? (
          <FirstVisitGuideCard />
        ) : (
          <IntroBanner />
        )}

        {aiAfterGuide}

        {venueGridReady && (
          <>
            {!hasFavorites && favoriteRuns}
            {/* グランプリ特集への導線（BOA-1724。開催の終わりまで、ja のときだけ） */}
            {i18n.language === "ja" && <GrandPrixTopBanner venuesData={venuesData} />}
            {/* SG開催中の会場への導線（集客レーン。SG の日だけ出る） */}
            <SgNowBanner venuesData={venuesData} />
            <TodaysVolatilityHighlights
              venuesData={venuesData}
              nowHHMM={nowHHMM}
            />
          </>
        )}
        {/* 本日のデータ一覧（BOA-402）への導線。高さを固定してCLSを出さない。
            /today は ja専用なので、ヘッダーと同じく ja のときだけ出す（BOA-653） */}
        {/* i18n-allow-start: ja のときだけ出す導線（遷移先が ja専用ページ） */}
        {!loading && i18n.language === "ja" && (
          <Link to="/today" className="home-digest-link">
            <span className="home-digest-link__label">
              📋 本日のデータ一覧
            </span>
            <span className="home-digest-link__desc">
              堅め・崩れやすいレースの一覧、逃げが堅い選手・昨日のフライング
            </span>
          </Link>
        )}
        {/* i18n-allow-end */}
      </div>
  );
}

// 本日の会場グリッドのセクション（見出し・更新表示・導入・グリッド）
function TodayVenuesSection({
  t,
  i18n,
  localize,
  nowHHMM,
  isFirstVisit,
  venuesData,
  loading,
  error,
  lastUpdated,
  isRefreshing,
  handleRefresh,
  nextOpenDates,
}) {
  return (
          <section className="race-list-section" id="today-venues">
            <h2>
              🏁 {t("home.todayRaces")}{" "}
              {formatDateShortLocalized(getTodayJST(), i18n.resolvedLanguage)}
            </h2>
            <p className="free-access-notice">
              ✅ <strong>{t("home.freeAccessNoticeStrong")}</strong>{" "}
              {t("home.freeAccessNoticeRest")}
            </p>
            <UpdateStatus
              lastUpdated={lastUpdated}
              dataType={t("home.dataType")}
              onRefresh={handleRefresh}
              isRefreshing={isRefreshing}
            />
            {/* まもなく締切のレース（PV09 T1、BOA-1690）。案内より上。取得の失敗時は出さない */}
            {!error && <UpcomingDeadlineRaces {...{ venuesData, nowHHMM, loading }} />}
            {/* 注意度の一覧（崩れやすい・堅め）への入口。最初の画面の近く、締切が近いレースの直下（日和の比較 2026-12-03） */}
            {i18n.language === "ja" && <HomeCautionEntry />}
            {/* 毎日の近道（導線の点検 2026-12-01）。置き場は締切が近いレースの直下（オーナー 12/1） */}
            {i18n.language === "ja" && <DailyShortcuts />}
            <HomeTodayBoard
              {...{ t, i18n, localize, nowHHMM, isFirstVisit, venuesData, loading, error, nextOpenDates }}
            />
          </section>
  );
}

// ブログ記事セクション
function HomeBlogSection({ t, i18n, localize }) {
  return (
          <section className="blog-preview-section">
            <h2>📝 {t("home.blogTitle")}</h2>
            <p className="blog-preview-lead">{t("home.blogDesc")}</p>

            {(() => {
              // 記事の選び方はボット向け HTML（botPageModel.js）と共有する
              const { popularPosts, newPosts } = getHomeBlogPosts(
                i18n.resolvedLanguage,
              );

              const renderCard = (post) => (
                <Link
                  to={localize(`/blog/${post.id}`)}
                  key={post.id}
                  className="blog-preview-card"
                >
                  <span className="blog-preview-category">{post.category}</span>
                  <h3 className="blog-preview-title">{post.title}</h3>
                  <p className="blog-preview-desc">{post.description}</p>
                  <div className="blog-preview-meta">
                    <span>{post.readTime}</span>
                  </div>
                </Link>
              );

              return (
                <>
                  <h3 className="blog-preview-subheading">
                    🌟 {t("home.popularArticles")}
                  </h3>
                  <div className="blog-preview-grid">
                    {popularPosts.map(renderCard)}
                  </div>

                  <h3 className="blog-preview-subheading">
                    🆕 {t("home.newArticles")}
                  </h3>
                  <div className="blog-preview-grid">
                    {newPosts.map(renderCard)}
                  </div>
                </>
              );
            })()}

            <div className="blog-preview-cta">
              <Link to={localize("/blog")} className="blog-preview-btn">
                {t("home.viewAllPosts")}
              </Link>
            </div>
          </section>
  );
}

// ページ下部のフッター（リンク・免責・最新記事の更新日）
function TodayVenueFooter({ t, i18n }) {
  return (
      <Footer
        links={[
          { to: "/blog", label: t("footer.blog") },
          { to: "/about", label: "About" },
          { to: "/profile", label: t("footer.operator") },
          { to: "/faq", label: "FAQ" },
          { to: "/privacy", label: t("footer.privacy") },
          { to: "/terms", label: t("footer.terms") },
          { to: "/contact", label: t("footer.contact") },
          {
            to: "/responsible-gambling",
            label: t("footer.responsibleGambling"),
          },
        ]}
        extra={
          <>
            <p>{t("home.disclaimer")}</p>
            <p className="site-footer-updated">
              {(() => {
                const latestPost = getLatestPosts(1, i18n.resolvedLanguage)[0];
                return latestPost
                  ? t("home.blogLastUpdated", {
                      date: formatDateLongLocalized(
                        latestPost.date,
                        i18n.resolvedLanguage,
                      ),
                    })
                  : "";
              })()}
            </p>
          </>
        }
      />
  );
}

export { TodayVenuesSection, HomeBlogSection, TodayVenueFooter };
