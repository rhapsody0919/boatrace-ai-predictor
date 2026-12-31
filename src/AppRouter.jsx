import {
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { Suspense, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  SUPPORTED_LANGUAGES,
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  getAvailableLanguages,
} from "./config/languages";
import { refreshAdsOnRouteChange, trackPageView } from "./utils/analytics";
import { pageViewPath } from "./utils/raceUrlState";
import useSingleTitle from "./hooks/useSingleTitle";
import usePageHeadHandoff from "./hooks/usePageHeadHandoff";
import ScrollToTop from "./components/ScrollToTop";
import App from "./App";
import VenueGridPage from "./pages/VenueGridPage";
import VenueRaceListPage from "./pages/VenueRaceListPage";
import MeetPage from "./pages/MeetPage";
import RaceDetailPage from "./pages/RaceDetailPage";
import Blog from "./pages/Blog";
import BlogPost from "./pages/BlogPost";
import About from "./pages/About";
import FAQ from "./pages/FAQ";
import HowToUse from "./pages/HowToUse";
import SiteUpdates from "./pages/SiteUpdates";
import GrandPrixPage from "./pages/GrandPrixPage";
import RaceHistory from "./pages/RaceHistory";
import RacerProfile from "./pages/RacerProfile";
import RacersPage from "./pages/RacersPage";
import StRankingPage from "./pages/StRankingPage";
import FormRankingPage from "./pages/FormRankingPage";
import TechniqueRankingPage from "./pages/TechniqueRankingPage";
import Profile from "./pages/Profile";
import AccuracyHistory from "./pages/AccuracyHistory";
import AiPrediction from "./pages/AiPrediction";
import MorningDataDigest from "./pages/MorningDataDigest";
import TodaySheet from "./pages/TodaySheet";
import ContentHub from "./pages/ContentHub";
import EnglishGuide from "./pages/EnglishGuide";
import ZhTwGuide from "./pages/ZhTwGuide";
import KoGuide from "./pages/KoGuide";
import ResponsibleGambling from "./pages/ResponsibleGambling";
import CookieConsent from "./components/CookieConsent";
import Header from "./components/Header";
import SiteFeedback from "./components/siteFeedback/SiteFeedback";
import HreflangTags from "./components/HreflangTags";
import { withLocale } from "./components/withLocale";
import LocaleLoadError from "./components/LocaleLoadError";
import ChunkBoundary from "./components/ChunkBoundary";
import {
  WinningTechniqueAnalysis,
  ThinkingAssistPage,
  MyDashboard,
  Holmes,
  Poirot,
  AdminRules,
  SnsHubAdmin,
  SnsHubAutoSendPage,
  SnsHubMetricsPage,
  SnsHubLibraryPage,
  EnglishVenueGuide,
  EnglishVenueGuides,
  EnglishVenueRegionHub,
  ZhTwVenueGuide,
  ZhTwVenueGuides,
  ZhTwVenueRegionHub,
  KoVenueGuide,
  KoVenueGuides,
  KoVenueRegionHub,
} from "./lazyScreens";


// 旧ハッシュURLからのリダイレクトを処理するコンポーネント
function HashRedirect() {
  const location = useLocation();

  useEffect(() => {
    // ハッシュがある場合、対応するパスにリダイレクト
    if (location.hash) {
      const hash = location.hash.slice(1); // '#' を除去
      const validPaths = [
        "races",
        "hit-races",
        "accuracy",
        "picks",
        "privacy",
        "terms",
        "contact",
      ];
      if (validPaths.includes(hash)) {
        // ハッシュを削除してパスに変換
        const newPath = hash === "races" ? "/" : `/${hash}`;
        window.history.replaceState(null, "", newPath);
        window.location.reload();
      }
    }
  }, [location]);

  return null;
}

// 旧 /outcome-distribution はデータ分析ツールの1タブに統合済み（BOA-152）
// venue_code は維持しつつ tab=outcome を付与してリダイレクトする
function OutcomeDistributionRedirect() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  params.set("tab", "outcome");
  return <Navigate to={`/winning-technique?${params.toString()}`} replace />;
}

// 「今日のおすすめ」（3モデル運用の推奨レース表示）はFR6で廃止。
// 新モデル（unified）の相当ページはトップページに統合されているため、
// 旧URLへの直接アクセスはトップへリダイレクトする（ブログ等の既存リンクの到達性維持）
// 注: ホームズ5探偵・ポアロは当初廃止対象としたが、/holmes は元々ナビ非公開のα版検証ページで、
// Watson/Mycroft等の実験モデルが別セッションで現在も活発に開発中と判明したため復元した
// （2026-08-14、e2eテストとの衝突・並行開発中のPRで発覚）
function LegacyModelPageRedirect() {
  return <Navigate to="/" replace />;
}

// 管理画面は、ブラウザのURLが middleware.js の matcher と同じ綴りのときだけ描画する（BOA-555）。
// Basic認証は middleware がかけるが、Vercel の matcher は生のURLで照合し、React Router は
// デコード後・大文字小文字を区別せずに照合する。そのため /admin/rule%73 や /ADMIN/RULES は
// 認証を通らずに index.html が返り、そのまま管理画面を描画してしまう。綴りが違えばトップへ戻す
function AdminRouteGuard({ path, children }) {
  return window.location.pathname === path ? (
    children
  ) : (
    <Navigate to="/" replace />
  );
}

// ルート変更時にAuto Adsを再スキャン
function AdRefresh() {
  const location = useLocation();

  useEffect(() => {
    refreshAdsOnRouteChange();
  }, [location.pathname]);

  return null;
}

// 初回表示を含む全てのルート変更を GA4 のページビューとして送信する（BOA-531）。
// 少し待ってから送るのは、直後に別URLへ置き換わる経由地を数えないため
// （InitialLanguageRedirect の / → /en/、LocalizedLayout の location.replace 等）。
// 待つ間にURLが変われば cleanup で取り消され、最終的なURLだけが1回送られる
const PAGE_VIEW_SETTLE_MS = 500;

// 生の HTML に差し込んだ head を React の head へ受け渡す（ADR-0114 決定3）。パスは Router から渡す
function PageHeadHandoff() {
  usePageHeadHandoff(useLocation().pathname);
  return null;
}

function PageViewTracker() {
  const { pathname, search } = useLocation();
  // レース詳細のタブ・艇の選択（?tab=・?boat=）は、選ぶたびに URL を書き換える（BOA-493）。
  // それを除いた URL の変化だけを1件と数える。除かないと押した回数だけ PV が増える
  const path = pageViewPath(pathname, search);

  useEffect(() => {
    const id = setTimeout(() => trackPageView(path), PAGE_VIEW_SETTLE_MS);
    return () => clearTimeout(id);
  }, [path]);

  return null;
}

// 言語別の入門ガイド（日本語はコンテンツハブを表示）
const GUIDE_BY_LANG = {
  en: EnglishGuide,
  "zh-TW": ZhTwGuide,
  ko: KoGuide,
};

// 言語別の会場別ビジターガイド（対応言語は config の LANGUAGE_ONLY_PATHS と合わせて管理する）
// RegionHub は地域ハブページ（対応言語は LANGUAGE_ONLY_PATHS["/venues/region"]）
const VENUE_GUIDE_BY_LANG = {
  en: {
    List: EnglishVenueGuides,
    Detail: EnglishVenueGuide,
    RegionHub: EnglishVenueRegionHub,
  },
  "zh-TW": {
    List: ZhTwVenueGuides,
    Detail: ZhTwVenueGuide,
    RegionHub: ZhTwVenueRegionHub,
  },
  ko: {
    List: KoVenueGuides,
    Detail: KoVenueGuide,
    RegionHub: KoVenueRegionHub,
  },
};

// 言語別に共通のルート定義（言語プレフィックス配下でも相対パスで再利用）
function LocalizedRoutes({ lng = "ja" }) {
  const Guide = GUIDE_BY_LANG[lng] ?? ContentHub;
  const VenueGuide = VENUE_GUIDE_BY_LANG[lng];
  return (
    <Routes>
      {/* 開催場一覧（トップ）: 会場一覧 → 会場別レース一覧 → レース詳細の3階層ナビ */}
      <Route path="/" element={<VenueGridPage />} />
      <Route path="venue/:venueCode" element={<VenueRaceListPage />} />
      {/* 節ページ（SG/G1/G2 の全選手の得点率ランキング・準優ボーダー・勝ち上がり、BOA-682） */}
      <Route path="venue/:venueCode/meet/:startDate" element={<MeetPage />} />
      <Route path="race/:raceId" element={<RaceDetailPage />} />
      {/* 思考アシスト（BOA-430）。ja 専用（languages.js の JA_ONLY_UNDER_TRANSLATED）。言語付きの URL は ja 版へ移る */}
      <Route path="race/:raceId/assist" element={<ThinkingAssistPage />} />

      {/* タブページ（SEO対応: 個別URL） */}
      {/* 展開予測の的中一覧は BOA-822 で廃止。/accuracy（イン崩れ注意度の実績）へ移す。vercel.json も 307 */}
      <Route path="hit-races" element={<Navigate to="/accuracy" replace />} />
      <Route path="accuracy" element={<App tab="accuracy" />} />
      <Route path="picks" element={<LegacyModelPageRedirect />} />
      <Route path="accuracy/history" element={<AccuracyHistory />} />
      <Route
        path="outcome-distribution"
        element={<OutcomeDistributionRedirect />}
      />
      <Route path="winning-technique" element={<WinningTechniqueAnalysis />} />
      {/* AI予想の仕組みと成績（docs/design/ai-prediction-page/）。ja 専用のため TRANSLATED_PATHS には登録しない */}
      <Route path="ai-prediction" element={<AiPrediction />} />
      {/* 本日のデータ一覧（BOA-402）。ja専用のためTRANSLATED_PATHSには登録しない */}
      <Route path="today" element={<MorningDataDigest />} />
      {/* マイボード（ja 専用・noindex。入口は T5a まで出さない、docs/design/my-dashboard/） */}
      <Route path="my" element={<MyDashboard />} />
      {/* /today の X 投稿の型 b の画像の撮影用（人が見るページではない。noindex、ja 専用） */}
      <Route path="share/today-sheet" element={<TodaySheet />} />
      <Route path="privacy" element={<App tab="privacy" />} />
      <Route path="terms" element={<App tab="terms" />} />
      <Route path="contact" element={<App tab="contact" />} />

      {/* Race History Routes */}
      <Route path="races" element={<RaceHistory />} />
      <Route path="races/:date" element={<VenueGridPage />} />
      <Route path="races/:date/:venueCode" element={<VenueRaceListPage />} />

      {/* Racer Profile Route（ja専用、TRANSLATED_PATHS未登録） */}
      <Route path="racer/:racerId" element={<RacerProfile />} />

      {/* Racer List Route（ja専用、TRANSLATED_PATHS未登録） */}
      <Route path="racers" element={<RacersPage />} />
      {/* スタートの速さランキング（ja専用、TRANSLATED_PATHS未登録） */}
      <Route path="racers/st-ranking" element={<StRankingPage />} />
      {/* 直近30走の2連対率ランキング（ja専用、TRANSLATED_PATHS未登録） */}
      <Route path="racers/form-ranking" element={<FormRankingPage />} />
      {/* 決まり手別の1着率ランキング（ja専用、TRANSLATED_PATHS未登録） */}
      <Route path="racers/technique-ranking" element={<TechniqueRankingPage />} />

      {/* Blog Routes */}
      <Route path="blog" element={<Blog />} />
      <Route path="blog/:id" element={<BlogPost />} />

      {/* Other Pages */}
      <Route path="about" element={<About />} />
      <Route path="faq" element={<FAQ />} />
      <Route path="how-to-use" element={<HowToUse />} />
      {/* 更新のお知らせ（ja 専用、docs/design/site-updates/） */}
      <Route path="updates" element={<SiteUpdates />} />
      {/* グランプリの特集（ja 専用、年なしの永続の URL、BOA-1724） */}
      <Route path="grandprix" element={<GrandPrixPage />} />
      <Route path="profile" element={<Profile />} />
      {/* 言語別: 初心者向け入門ガイド（対応言語は GUIDE_BY_LANG）、日本語はコンテンツハブ */}
      <Route path="guide" element={<Guide />} />

      {/* 言語専用: 会場別ビジターガイド（インバウンド観光クエリ向け。対応言語は config の LANGUAGE_ONLY_PATHS） */}
      {getAvailableLanguages("/venues").some((l) => l.code === lng) &&
        VenueGuide && (
          <>
            <Route path="venues" element={<VenueGuide.List />} />
            <Route path="venues/:slug" element={<VenueGuide.Detail />} />
          </>
        )}
      {/* 言語専用: 地域別ビジターガイドハブ（対応言語は config の LANGUAGE_ONLY_PATHS） */}
      {getAvailableLanguages("/venues/region").some((l) => l.code === lng) &&
        VenueGuide?.RegionHub && (
          <Route
            path="venues/region/:regionSlug"
            element={<VenueGuide.RegionHub />}
          />
        )}
      <Route path="responsible-gambling" element={<ResponsibleGambling />} />

      {adminRoutes()}

      {/* α版・動線非公開ページ（Watson/Mycroft等の実験モデルが継続開発中のため維持） */}
      <Route path="holmes" element={<Holmes />} />
      <Route path="poirot" element={<Poirot />} />

      {/* Fallback: 不明なパスはトップへ */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

// 管理画面のルート（LocalizedRoutes の Routes の子へそのまま展開する）
function adminRoutes() {
  return (
    <>
      {/* Admin Pages (Hidden)。Basic認証は middleware.js。綴り違いの回避は AdminRouteGuard で塞ぐ */}
      <Route
        path="admin/rules"
        element={
          <AdminRouteGuard path="/admin/rules">
            <AdminRules />
          </AdminRouteGuard>
        }
      />
      <Route
        path="admin/sns-hub"
        element={
          <AdminRouteGuard path="/admin/sns-hub">
            <SnsHubAdmin />
          </AdminRouteGuard>
        }
      />
      {/* SNS ハブは用途ごとに4ページ（2026-10-18）。Basic認証は middleware の /admin/sns-hub/:path* */}
      {[
        ["auto", <SnsHubAutoSendPage />],
        ["metrics", <SnsHubMetricsPage />],
        ["library", <SnsHubLibraryPage />],
      ].map(([sub, page]) => (
        <Route
          key={sub}
          path={`admin/sns-hub/${sub}`}
          element={
            <AdminRouteGuard path={`/admin/sns-hub/${sub}`}>
              {page}
            </AdminRouteGuard>
          }
        />
      ))}
    </>
  );
}

// URL プレフィックスと i18n の言語状態を同期（URL が唯一の情報源）
function LanguageSync({ lng }) {
  const { i18n } = useTranslation();

  useEffect(() => {
    // 保存の言語の訳がまだ無いと language と resolvedLanguage がずれるので、両方を見る
    if (i18n.language === lng && i18n.resolvedLanguage === lng) return;
    let left = false;
    withLocale(lng, () => !left && i18n.changeLanguage(lng));
    return () => {
      left = true;
    };
  }, [i18n, lng]);

  return null;
}

// 初回ロード時のみ: 言語設定がデフォルト言語以外のユーザーがトップ（/）に来たら /{lng}/ へ誘導
// - トップページ限定: 深いURL（/guide 等）への直アクセスは URL をそのまま尊重する
// - セッション中は再実行しない = LanguageSwitcher でのデフォルト言語切替と競合しない
let initialRedirectDone = false;

function InitialLanguageRedirect() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();

  useEffect(() => {
    if (initialRedirectDone) return;
    initialRedirectDone = true;

    if (pathname !== "/") return;
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (
      stored &&
      stored !== DEFAULT_LANGUAGE &&
      SUPPORTED_LANGUAGES.some((l) => l.code === stored)
    ) {
      navigate(`/${stored}/${search}`, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 初回マウント時のみ実行
  }, []);

  return null;
}

// 言語別レイアウト: URL プレフィックスに応じた言語へ同期。
// そのパスがその言語で提供されていない場合は ja 版へリダイレクトする
// （lang=en を宣言しながら日本語を配信するとブラウザ自動翻訳が発動せず、
// 検索エンジンにも矛盾シグナルを送るため）。
// isPathTranslated ではなく getAvailableLanguages で判定するのは、
// ブログ（PARTIALLY_TRANSLATED_PATHS）のように「言語ごとに提供有無が異なる」
// パスがあるため。isPathTranslated は言語非依存の真偽値しか返さず、
// これで判定すると対応外言語（zh-TW/ko等）でもリダイレクトされず、
// lang属性と実コンテンツの言語が食い違って配信されるバグになる
// （docs/adr/0005-blog-partial-translation-routing.md参照、code-reviewで発見・修正）
function LocalizedLayout({ lng }) {
  const { pathname, search } = useLocation();

  const isUntranslatedPath =
    lng !== DEFAULT_LANGUAGE &&
    !getAvailableLanguages(pathname.slice(lng.length + 1) || "/")
      .map((l) => l.code)
      .includes(lng);

  // history.replaceStateベースのクライアントサイド遷移（React RouterのNavigate）は
  // HTTPレベルの301/302ではなく、GoogleもHistory APIによるURL変更を
  // リダイレクトとして扱わない（window.location系の遷移のみ認識する）。
  // 実際に検証したところ、Navigateによる遷移は同一の同期処理内で完結し
  // 外部から一切観測できないため、noindexメタタグを添えても無意味だった。
  // window.location.replaceで実際のフルナビゲーションを発生させ、
  // Googleがこのパスを「/{lng}/...から/...へのリダイレクト」と正しく
  // 認識できるようにする（2026-08-16、多言語SEO技術基盤調査で発見・修正）
  useEffect(() => {
    if (isUntranslatedPath) {
      const basePath = pathname.slice(lng.length + 1) || "/";
      window.location.replace(`${basePath}${search}`);
    }
  }, [isUntranslatedPath, pathname, search, lng]);

  if (isUntranslatedPath) {
    return null;
  }

  return (
    <>
      <LanguageSync lng={lng} />
      <LocalizedRoutes lng={lng} />
    </>
  );
}

// 塊が取れなかった時は失敗の画面だけを出す。画面を移ると畳む
function ChunkGuard({ children }) {
  const { pathname } = useLocation();
  return <ChunkBoundary resetKey={pathname}>{children}</ChunkBoundary>;
}

// 訳の失敗の一言。別の画面へ移ったら消すので、今の path を渡す
function LocaleNotice() {
  return <LocaleLoadError pathname={useLocation().pathname} />;
}

export default function AppRouter() {
  useSingleTitle();
  return (
    <>
      <HashRedirect />
      <CookieConsent />
      <SiteFeedback />
      <LocaleNotice />
      <InitialLanguageRedirect />
      {/* 失敗の画面の間も残す（中に置くと作り直しになり、失敗の画面から移った先が前の位置のまま始まる） */}
      <ScrollToTop />
      <ChunkGuard>
        {/* page_view・head は画面と同じ Suspense に置く。塊が来る前に前の title で送らない */}
        {/* 分けた画面を直に開いた時と読み直しの後は、塊が届くまでヘッダだけを出す（白いままにしない） */}
        {/* 控えのヘッダは押せない（押した後で画面のヘッダに差し替わり、開いたメニューが閉じる） */}
        <Suspense fallback={<div className="app" inert><Header /></div>}>
          <AdRefresh />
          <PageViewTracker />
          <PageHeadHandoff />
          <HreflangTags />
          <Routes>
            {SUPPORTED_LANGUAGES.filter(
              ({ code }) => code !== DEFAULT_LANGUAGE,
            ).map(({ code }) => (
              <Route
                key={code}
                path={`/${code}/*`}
                element={<LocalizedLayout lng={code} />}
              />
            ))}
            <Route path="/*" element={<LocalizedLayout lng={DEFAULT_LANGUAGE} />} />
          </Routes>
        </Suspense>
      </ChunkGuard>
    </>
  );
}
