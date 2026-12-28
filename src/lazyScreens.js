import { lazyPage } from "./components/lazyPage";

// 大きくて検索の入口でない画面だけを塊に分ける。検索の入口（トップ・/today・会場・レース・選手）と記事・
// 小さい検索向けの画面は束に残す（段を増やさない。クロールの後の配備で塊が 404 になる画面を作らない）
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
