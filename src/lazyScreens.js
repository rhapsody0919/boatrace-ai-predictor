import { lazyPage } from "./components/lazyPage";

// 起動に要らない画面を塊に分ける。トップ・/today・会場・レース・選手と記事の本文は束に残す。
// 直に開いた時の塊の先読みは src/pure/articlePreload.js の PAGE_TARGETS（足す時は両方に書く）
export const WinningTechniqueAnalysis = lazyPage(() => import("./pages/WinningTechniqueAnalysis"));
export const ThinkingAssistPage = lazyPage(() => import("./pages/ThinkingAssistPage"));
export const MyDashboard = lazyPage(() => import("./pages/MyDashboard"));
export const Holmes = lazyPage(() => import("./pages/Holmes"));
export const Poirot = lazyPage(() => import("./pages/Poirot"));
export const AdminRules = lazyPage(() => import("./pages/admin/AdminRules"));
export const SnsHubAdmin = lazyPage(() => import("./pages/admin/SnsHubAdmin"));
export const SnsHubAutoSendPage = lazyPage(() => import("./pages/admin/sns-hub/AutoSendPage"));
export const SnsHubMetricsPage = lazyPage(() => import("./pages/admin/sns-hub/MetricsPage"));
export const SnsHubLibraryPage = lazyPage(() => import("./pages/admin/sns-hub/LibraryPage"));
export const FAQ = lazyPage(() => import("./pages/FAQ"));
export const HowToUse = lazyPage(() => import("./pages/HowToUse"));
export const About = lazyPage(() => import("./pages/About"));
export const SiteUpdates = lazyPage(() => import("./pages/SiteUpdates"));
export const ResponsibleGambling = lazyPage(() => import("./pages/ResponsibleGambling"));
export const GrandPrixPage = lazyPage(() => import("./pages/GrandPrixPage"));
export const EnglishGuide = lazyPage(() => import("./pages/EnglishGuide"));
export const ZhTwGuide = lazyPage(() => import("./pages/ZhTwGuide"));
export const KoGuide = lazyPage(() => import("./pages/KoGuide"));
export const StRankingPage = lazyPage(() => import("./pages/StRankingPage"));
export const FormRankingPage = lazyPage(() => import("./pages/FormRankingPage"));
export const TechniqueRankingPage = lazyPage(() => import("./pages/TechniqueRankingPage"));
export const RacersPage = lazyPage(() => import("./pages/RacersPage"));
export const RaceHistory = lazyPage(() => import("./pages/RaceHistory"));
export const AccuracyHistory = lazyPage(() => import("./pages/AccuracyHistory"));
export const Blog = lazyPage(() => import("./pages/Blog"));
export const Profile = lazyPage(() => import("./pages/Profile"));
export const AiPrediction = lazyPage(() => import("./pages/AiPrediction"));
export const ContentHub = lazyPage(() => import("./pages/ContentHub"));
export const TodaySheet = lazyPage(() => import("./pages/TodaySheet"));
// 言語の会場ガイド。1つの言語の3画面は同じ塊
const guidePage = (load, name) => lazyPage(() => load().then((m) => ({ default: m[name] })));
const enVenues = () => import("./pages/EnglishVenueGuide");
const zhTwVenues = () => import("./pages/ZhTwVenueGuide");
const koVenues = () => import("./pages/KoVenueGuide");
export const EnglishVenueGuide = guidePage(enVenues, "default");
export const EnglishVenueGuides = guidePage(enVenues, "EnglishVenueGuides");
export const EnglishVenueRegionHub = guidePage(enVenues, "EnglishVenueRegionHub");
export const ZhTwVenueGuide = guidePage(zhTwVenues, "default");
export const ZhTwVenueGuides = guidePage(zhTwVenues, "ZhTwVenueGuides");
export const ZhTwVenueRegionHub = guidePage(zhTwVenues, "ZhTwVenueRegionHub");
export const KoVenueGuide = guidePage(koVenues, "default");
export const KoVenueGuides = guidePage(koVenues, "KoVenueGuides");
export const KoVenueRegionHub = guidePage(koVenues, "KoVenueRegionHub");
