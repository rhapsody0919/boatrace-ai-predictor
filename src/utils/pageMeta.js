/**
 * トップ（/）と会場ページ（本日分 /venue/:code・過去日付 /races/:date/:code）の title・meta description・canonical を作る。
 *
 * 人のページ（VenueGridPage・VenueRaceListPage）と、ボット向け HTML の関数（ADR 0089。ja 固定）が
 * 同じ値を出すよう、1箇所で組む。t は i18next の t（人のページは useTranslation、ボットは ja の
 * インスタンス）。Node からも import するため、ブラウザ専用の依存を持ち込まない。
 * 検証: scripts/maintenance/verify-bot-page-model.js
 */
import { localizePath } from "../pure/localizePath.js";
import { getVenueSeriesTitle } from "../shared/venueSeriesTitle.js";
import { VENUE_SUMMARY_STATS } from "../data/venueSummaryStats.js";
import { formatCount, formatRate } from "./venueSummary.js";

const SITE_ORIGIN = "https://www.boat-ai.jp";

/**
 * @param {(key: string, params?: object) => string} t
 * @param {string} lang - i18n の言語コード
 * @returns {{title: string, description: string, canonical: string}}
 */
export function getTopPageMeta(t, lang) {
  return {
    title: t("meta.title"),
    description: t("meta.description"),
    canonical: `${SITE_ORIGIN}${localizePath("/", lang)}`,
  };
}

/**
 * 会場ページ（本日分）。SG・G1 開催中は節タイトルを入れる（getVenueSeriesTitle）。
 * 4言語で出すページなので、canonical は表示中の言語の URL（hreflang・sitemap と合わせる。SEO 点検 F1、#1395）。
 * ボット向け HTML（ADR 0089）は ja なので接頭辞なし
 *
 * @param {(key: string, params?: object) => string} t
 * @param {number} venueCode - 1〜24
 * @param {{raceGrade?: string|null, raceTitle?: string|null}[]} races - 会場の本日のレース（レース番号順）
 * @param {string} [lang] - 表示中の言語（既定は ja）
 * @returns {{title: string, description: string, canonical: string}}
 */
export function getTodayVenuePageMeta(t, venueCode, races, lang = "ja") {
  const series = getVenueSeriesTitle(races);
  const params = { venue: t(`venues.${venueCode}`), series };
  const body = t(
    series
      ? "venueRaceList.metaDescriptionSeries"
      : "venueRaceList.metaDescription",
    params,
  );
  // 要約は ja だけ（新しい文は訳さない、オーナー 2026-11-06）。節の開催中も同じ1文を頭に置く
  const summary = lang === "ja" ? venueMetaSummary(t, venueCode) : null;
  return {
    title: t(
      series ? "venueRaceList.metaTitleSeries" : "venueRaceList.metaTitle",
      params,
    ),
    description: summary ? `${summary}${body}` : body,
    canonical: `${SITE_ORIGIN}${localizePath(`/venue/${venueCode}`, lang)}`,
  };
}

/**
 * 会場ページの description の頭に置く要約1文（会場×特徴、オーナー 2026-12-04「今の文には触れず頭に1文だけ足す」）。
 * 会場×特徴の検索の抜粋に、1コースの1着率を母数と窓の終わりの日つきで出す。高い・低いは画面の1文（#4474）と同じく
 * 全国との差が偶然の幅を超えた会場だけ（vsNational.course1）。値が無い会場は null
 *
 * @param {(key: string, params?: object) => string} t
 * @param {number} venueCode - 1〜24
 * @param {typeof VENUE_SUMMARY_STATS} [stats]
 * @returns {string|null}
 */
export function venueMetaSummary(t, venueCode, stats = VENUE_SUMMARY_STATS) {
  const venue = stats.venues[venueCode];
  const course1 = venue?.courses.find((c) => c.course === 1);
  const national1 = stats.national.courses.find((c) => c.course === 1);
  if (!course1 || !national1) return null;
  const [y, m, d] = stats.to.split("-").map(Number);
  const key = { higher: "metaSummaryHigher", lower: "metaSummaryLower" }[venue.vsNational?.course1] ?? "metaSummaryPlain";
  return t(`venueRaceList.${key}`, {
    venue: t(`venues.${venueCode}`),
    to: `${y}年${m}月${d}日`,
    races: formatCount(venue.races),
    rate: formatRate(course1.rate),
    national: formatRate(national1.rate),
  });
}

// 会場ページ（過去日付）の title・description・canonical は middleware も使うので src/pure/pageHead.js に置く
export { getPastVenuePageMeta } from "../pure/pageHead.js";

/**
 * 会場ページ（本日分）のパンくず（ホーム › 会場名）。画面の Breadcrumb と、ボット向け HTML の BreadcrumbList が同じ値を使う
 *
 * @param {(key: string, params?: object) => string} t
 * @param {number} venueCode - 1〜24
 * @param {string} [lang] - 表示中の言語（既定は ja）
 * @returns {{name: string, url: string}[]}
 */
export function getTodayVenueBreadcrumbItems(t, venueCode, lang = "ja") {
  return [
    { name: t("analysisPage.breadcrumbHome"), url: localizePath("/", lang) },
    {
      name: t(`venues.${venueCode}`),
      url: localizePath(`/venue/${venueCode}`, lang),
    },
  ];
}

/**
 * グランプリの特集（/grandprix、ja 専用）の title（オーナー承認のモック 2026-12-04「日ごとの題名」）。開催中で今日の番組の日目が
 * 取れた日は「1着の結果と番組｜（検索語）グランプリ2026 3日目｜トライアル2nd｜大村｜龍神レーダー」の形、それ以外は特集の題名。日目は番組から（#4271 の grandPrixTodayOf）。
 * 頭の「1着の結果と番組」は検索の語「グランプリ 結果」に合わせ、画面が出す範囲（その日の番組と、終わったレースの1着だけ）に絞った言い方
 * （seo-marketer・wording-editor 審査 2026-12-15）。特集の題名に「結果」を入れない（開催前・開催後は今年の結果を出さないため）。
 * 題名の検索語は画面に出ないメタだけの暫定の例外（verify-kyotei-wording.js の例外1）。行は kyotei-wording-allowlist.json に載せる
 *
 * @param {{year: number, venueName: string, shortDates: string}} edition
 * @param {{day: number}|null} programDay - 今日の番組の日目（1〜6）。無ければ null
 * @returns {{title: string}}
 */
export function getGrandPrixPageTitle({ year, venueName, shortDates }, programDay) {
  if (!programDay) {
    return {
      title: `競艇グランプリ${year}特集｜${venueName}${shortDates}の日程・トライアルの仕組み・過去の優勝戦｜龍神レーダー`,
    };
  }
  const { day } = programDay;
  const dayLabel = day === 1 ? "初日" : day === 6 ? "最終日" : `${day}日目`;
  const stage = day <= 2 ? "トライアル1st" : day <= 5 ? "トライアル2nd" : "優勝戦";
  return {
    title: `1着の結果と番組｜競艇グランプリ${year} ${dayLabel}｜${stage}｜${venueName}｜龍神レーダー`,
  };
}

/**
 * グランプリの特集（/grandprix、ja 専用）の meta description（全期間で固定）。「結果」は過去の優勝戦と、開催期間中の終わったレースの1着に限って言う
 * （今年の優勝戦の結果は開催後に手で足すまで出ないため。seo-marketer・wording-editor 審査 2026-12-15）。予想は出さないので「予想」と書かない。
 * 頭の検索語は画面に出ないメタだけの暫定の例外（verify-kyotei-wording.js の例外1）
 *
 * @param {{year: number, venueName: string, shortDates: string}} edition
 * @returns {string}
 */
export function getGrandPrixPageDescription({ year, venueName, shortDates }) {
  return `競艇（ボートレース）のグランプリ（SG）${year}の日程と番組の特集。${venueName}で${shortDates}の6日間、開催期間中はその日のグランプリのレースの番組と、終わったレースの1着（号艇・選手名）を載せます。出場18人の獲得賞金、勝ち上がりの仕組み、${venueName}のコース別の1着率、過去の優勝戦の結果も。`;
}
