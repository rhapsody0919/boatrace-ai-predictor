/**
 * ボット向け HTML（ADR 0089）の中身を、/api/races/today の JSON から組む。
 *
 * - 人の画面の部分集合にする。人のトップ（VenueGridPage・VenueGridCard）と会場ページ（VenueRaceListPage・
 *   RaceCard）が出している文字のうち、開催の予定（会場名・節の名前・レース番号・締切時刻・グレード・中止）
 *   と、ページの見出し・最終更新時刻・title・meta description・canonical・パンくず（BreadcrumbList 用）だけを入れる。
 *   会場ページには、見出しの直下の常設の要約2行（VenueSummaryLines と同じ venueSummaryLines、BOA-1189）も入れる
 * - 整形は人の画面と同じ transformTodayRaces、文字は人の画面と同じ関数（raceListDisplay.js・pageMeta.js）と
 *   i18n のキーで作る。t は表示する言語の i18next の t を渡す（既定は ja。言語版は BOA-848 の第2段）
 * - リンク先・canonical・パンくずは、人の画面と同じく localizePath で言語の接頭辞を付ける（ja は接頭辞なし）
 * - トップには、人のトップの説明の本文（HomeAiIntro: 紹介文・龍神ソナーと思考アシストの案内・成績ページへのリンク・
 *   よくある質問と FAQPage）、ブログ欄（注目・新着の記事）、言語版の案内の帯（IntroBanner）も入れる。
 *   文言は人の画面と同じ i18n のキー、FAQ と記事の選び方は人の画面と同じ関数（homeAiIntroFaq.js・blogPosts.js）
 * - 選手一覧・オッズ・払戻・着順・展開予測・荒れ度は入れない（ADR 0089 決定7）。
 *   トップの「本日のイン崩れ注意度ハイライト」（TodaysVolatilityHighlights）も入れない
 * - 時刻で変わる状態（次のレース・締切間近・発売中・全レース終了）は入れない（同 決定3）。
 *   節の日目だけは人のカードに合わせ、次レースが残る会場に限って出す（BOA-1220）。
 *   トップの「まもなく締切のレース」の節（PV09 T1、BOA-1690）は票の決定で人と同じ行を同じ並びに出す
 *   （行の選び方は人の画面と同じ src/pure/upcomingDeadlineRaces.js。nowHHMM が無ければ出さない）
 * - 形が壊れた入力は例外にする。正しく取れて0件のときだけ「開催なし」のモデルを返す（ADR 0069）
 *
 * Node から import するため、ブラウザ専用の依存を持ち込まない。検証: scripts/maintenance/verify-bot-page-model.js
 */
import { ALL_VENUE_CODES, OPERATOR_NAME } from "../constants/index.js";
import { transformTodayRaces } from "./todayRaces.js";
import {
  getTopPageMeta,
  getTodayVenuePageMeta,
  getTodayVenueBreadcrumbItems,
} from "./pageMeta.js";
import {
  findNextRace,
  venueNameOf,
  venueCardHeadline,
  gradeConfigOf,
  raceNumberLabel,
  deadlineValueText,
  pickUpcomingDeadlineRaces,
} from "./raceListDisplay.js";
import { getVenueSeriesDayLabel } from "./raceDetailHeading.js";
import { isRaceCancelled } from "./raceCancellation.js";
import { venueSummaryLines } from "./venueSummary.js";
import { getRaceId } from "./raceId.js";
import {
  formatDateShortLocalized,
  formatCapturedAtJst,
  formatUpdatedAtJstParts,
} from "./formatters.js";
import { localizePath } from "../pure/localizePath.js";
import { HOME_DATA_GUIDE } from "../pure/homeDataGuide.js";
import { HOME_AI_TAB_GUIDE } from "../pure/homeAiTabGuide.js";
import { venueLeadOf } from "../pure/venueLead.js";
import { raceDetailHref } from "../pure/raceTabHref.js";
import { IN_CAUTION_PUBLIC } from "../config/inCautionPublic.js";
import { buildFaqItems, isAssistShown, toFaqPageLd } from "./homeAiIntroFaq.js";
import { getHomeBlogPosts } from "../data/blogPosts.js";
import { AI_PREDICTION_ENTRY } from "../pure/aiPredictionPage.js";
import { meetBannerSeriesOf, seriesOfDate } from "./meetPageModel.js";

const DEFAULT_LANG = "ja";

/** /api/races/today の JSON が期待の形でない（取得の失敗を「開催なし」に化けさせないため、呼び出し側は 503 にする） */
export class TodayRacesShapeError extends Error {
  constructor(message) {
    super(message);
    this.name = "TodayRacesShapeError";
  }
}

const isObject = (v) => v !== null && typeof v === "object";

/**
 * 形を確かめる。人の画面（getRaces）は success と data の有無だけを見るが、ボット向けは会場・レースの
 * 中身まで見る（壊れた行を黙って落とすと、開催中の会場が「開催なし」に見える）
 */
export function assertTodayRacesJson(json) {
  if (!isObject(json)) {
    throw new TodayRacesShapeError(
      "/api/races/today の応答がオブジェクトでない",
    );
  }
  if (json.success !== true) {
    throw new TodayRacesShapeError(
      "/api/races/today の success が true でない",
    );
  }
  if (!Array.isArray(json.data)) {
    throw new TodayRacesShapeError("/api/races/today の data が配列でない");
  }
  json.data.forEach((venue, i) => {
    const code = venue?.place_cd ?? venue?.placeCd;
    if (!Number.isInteger(code) || code < 1 || code > 24) {
      throw new TodayRacesShapeError(
        `data[${i}] の会場コードが 1〜24 の整数でない: ${code}`,
      );
    }
    if (!Array.isArray(venue.races)) {
      throw new TodayRacesShapeError(
        `data[${i}]（会場 ${code}）の races が配列でない`,
      );
    }
    venue.races.forEach((race, j) => {
      if (!Number.isInteger(race?.raceNo)) {
        throw new TodayRacesShapeError(
          `data[${i}].races[${j}]（会場 ${code}）の raceNo が整数でない`,
        );
      }
    });
  });
}

// 整形した結果を会場コード→レース（レース番号順）にする
function racesByVenue(transformed) {
  return new Map(
    transformed.data.map((venue) => [
      venue.placeCd,
      [...venue.races].sort((a, b) => a.raceNo - b.raceNo),
    ]),
  );
}

// トップの UpdateStatus と同じ文言。時刻はボットの実行環境（UTC）に左右されないよう JST で書く
// （人の画面はブラウザのローカル時刻。日本のブラウザでは同じ文字になる）
function updatedText(t, scrapedAt) {
  const time = formatCapturedAtJst(scrapedAt);
  if (!time) return null;
  return t("updateStatus.updatedLabel", { dataType: t("home.dataType"), time });
}

// 説明文の直後の運営・データ・成績の3行（PV09 T2）。人の HomeAiIntro と同じキー・同じ並び・同じ年つき JST の時刻。
// /profile・/accuracy は ja だけのページなので（/hit-races は BOA-822 で /accuracy へ転送）、人の画面と同じく言語の接頭辞を付けない。
// 運営者の名は OPERATOR_NAME（/profile と同じ字、全言語で訳さない）。時刻が読めなければ updated は null（行は残す）
function buildAiIntroFacts(t, scrapedAt) {
  const updated = formatUpdatedAtJstParts(scrapedAt);
  return {
    operator: {
      text: t("home.aiIntro.operator", { name: OPERATOR_NAME }),
      link: { text: t("home.aiIntro.profileLink"), href: "/profile" },
    },
    data: {
      text: t("home.aiIntro.data"),
      updated: updated
        ? {
            datetime: updated.datetime,
            text: t("home.aiIntro.updated", updated),
          }
        : null,
    },
    results: {
      text: t("home.aiIntro.results"),
      links: [
        { text: t("home.aiIntro.accuracyLink"), href: "/accuracy" },
      ],
      note: t("home.aiIntro.hitRacesNote"),
    },
  };
}

// 人のトップの HomeAiIntro と同じ文言・同じ並び。思考アシストのカードと文は ja だけ（isAssistShown）
function buildAiIntro(t, lang, scrapedAt) {
  const showAssist = isAssistShown(lang);
  const faqItems = buildFaqItems(t, showAssist);
  return {
    title: t("home.aiIntro.title"),
    lead: t("home.aiIntro.lead"),
    aiTabGuide: lang === "ja" ? HOME_AI_TAB_GUIDE : null, // 人の HomeAiTabGuide と同じ定数（ja だけ）
    facts: buildAiIntroFacts(t, scrapedAt),
    // /ai-prediction は ja だけのページ（人の HomeAiIntro と同じ条件・同じ文・段落の後ろ）
    aiPrediction: lang === "ja" ? { ...AI_PREDICTION_ENTRY } : null,
    paragraphs: [
      t("home.aiIntro.method"),
      showAssist
        ? t("home.aiIntro.toolsIntro")
        : t("home.aiIntro.toolsIntroSonarOnly"),
    ],
    checkTitle: t("home.aiIntro.checkTitle"),
    tools: [
      {
        name: t("raceTabs.sonar"),
        where: t("home.aiIntro.sonarWhere"),
        questions: [t("home.aiIntro.sonarQ1"), t("home.aiIntro.sonarQ2")],
      },
      ...(showAssist
        ? [
            {
              name: t("raceDetailPage.assistSwitch.assist"),
              where: t("home.aiIntro.assistWhere"),
              questions: [
                t("home.aiIntro.assistQ1"),
                t("home.aiIntro.assistQ2"),
              ],
            },
          ]
        : []),
    ],
    steps: [
      t("home.aiIntro.step1"),
      t("home.aiIntro.step2", { button: t("raceCard.view") }),
      showAssist ? t("home.aiIntro.step3") : t("home.aiIntro.step3SonarOnly"),
    ],
    // 人の画面と同じページ内リンク（本日開催中のレースの欄）
    venuesLink: { text: t("home.aiIntro.venuesLink"), href: "#today-venues" },
    note: t("home.aiIntro.disclaimer"),
    ageNotice: t("home.aiIntro.ageNotice"),
    // データの入口の節（人の HomeDataGuide と同じ定数）。ja だけ（行き先が ja 専用）
    dataGuide: lang === "ja" ? HOME_DATA_GUIDE : null,
    faqTitle: t("home.aiIntro.faqTitle"),
    faqItems,
    faqPageLd: toFaqPageLd(faqItems),
  };
}

// 人のトップのブログ欄（blog-preview-section）と同じ記事・同じ順・同じ項目
function buildBlog(t, lang) {
  const { popularPosts, newPosts } = getHomeBlogPosts(lang);
  const card = (post) => ({
    href: localizePath(`/blog/${post.id}`, lang),
    category: post.category,
    title: post.title,
    description: post.description,
    readTime: post.readTime,
  });
  return {
    title: `📝 ${t("home.blogTitle")}`,
    lead: t("home.blogDesc"),
    groups: [
      {
        heading: `🌟 ${t("home.popularArticles")}`,
        posts: popularPosts.map(card),
      },
      { heading: `🆕 ${t("home.newArticles")}`, posts: newPosts.map(card) },
    ],
    allPostsLink: {
      text: t("home.viewAllPosts"),
      href: localizePath("/blog", lang),
    },
  };
}

// まもなく締切のレース（PV09 T1、BOA-1690）。人の UpcomingDeadlineRaces と同じ行・同じ並び・同じキー。残りが0なら null。
// イン崩れ注意度の札（「崩れやすい」）は入れない。人の画面は機能の公開（featureFlags の isInCautionEnabled）の後か
// 内部確認の印のときだけ出すが、featureFlags は window を読むのでこの木（Node）に持ち込めない（verify-bot-page-model）。
// 札を除いても人の画面の部分集合のまま。トップの注意度のハイライト（TodaysVolatilityHighlights）もボットに入れていない
function buildUpcomingDeadline(t, lang, transformed, nowHHMM) {
  const rows = pickUpcomingDeadlineRaces(transformed.data, nowHHMM);
  if (rows.length === 0) return null;
  return {
    title: `⏱️ ${t("home.upcomingDeadline.title")}`,
    rows: rows.map((r) => ({
      href: localizePath(`/race/${r.raceId}`, lang),
      race: `${venueNameOf(t, r.venueCode)} ${raceNumberLabel(r.raceNo)}`,
      deadline: {
        label: t("home.upcomingDeadline.deadline"),
        value: deadlineValueText(t, r.startTime),
      },
      gradeLabel: r.gradeLabel,
      finalLabel: r.isFinal ? t("raceStage.final") : null,
      racer: r.boat1,
    })),
  };
}

// 案内の帯（IntroBanner）。人の ja のトップは初回訪問なら FirstVisitGuideCard（i18n に無い日本語の固定文）を出し、
// 帯を出さない。クローラーは毎回初回訪問なので、ja は出さない。言語版は常に帯（閉じるボタンは入れない）
function buildIntroBanner(t, lang) {
  if (lang === DEFAULT_LANG) return null;
  return {
    text: t("home.introBannerText"),
    href: localizePath("/about", lang),
  };
}

/**
 * トップ（/）のモデル
 *
 * @param {unknown} todayJson - /api/races/today の応答
 * @param {{t: (key: string, params?: object) => string, today: string, nowHHMM?: string, lang?: string}} options - today は JST の日付（YYYY-MM-DD）。
 *   nowHHMM は JST の現在時刻（HH:MM）。無ければ日目を出さない。
 *   人の画面の見出しと同じく、実行時の JST の日付を渡す（0件の日は JSON に日付が無いため）。lang は表示する言語（既定 ja）
 */
export function buildTopModel(todayJson, { t, today, nowHHMM, lang = DEFAULT_LANG }) {
  assertTodayRacesJson(todayJson);
  const transformed = transformTodayRaces(todayJson);
  const byVenue = racesByVenue(transformed);

  const venues = ALL_VENUE_CODES.map((venueCode) => {
    const races = byVenue.get(venueCode) || [];
    const name = venueNameOf(t, venueCode);
    // 非開催の会場は名前だけ。人のカードの「次開催 M/D」は race_series から作るため、ここでは出さない。
    // 「本日開催なし」も、人の画面では次開催日が無い会場にしか出ないので出さない
    if (races.length === 0) return { venueCode, name, isOpen: false };
    const { gradeConfig, raceTitle } = venueCardHeadline(races);
    return {
      venueCode,
      name,
      isOpen: true,
      // 人のカードのリンク先（localize(`/venue/${code}`)。ja は接頭辞なし、会場コードは0埋めしない）
      href: localizePath(`/venue/${venueCode}`, lang),
      gradeLabel: gradeConfig?.label ?? null,
      raceTitle,
      seriesDayLabel:
        nowHHMM && findNextRace(races, nowHHMM)
          ? getVenueSeriesDayLabel(races, t)
          : null,
    };
  });

  return {
    // 言語プレフィックスを除いたパス（hreflang を組むのに使う）
    path: "/",
    lang,
    meta: getTopPageMeta(t, lang),
    heading: `🏁 ${t("home.todayRaces")} ${formatDateShortLocalized(today, lang)}`,
    updatedText: updatedText(t, transformed.scrapedAt),
    upcomingDeadline: buildUpcomingDeadline(t, lang, transformed, nowHHMM),
    openVenueCount: venues.filter((v) => v.isOpen).length,
    venues,
    introBanner: buildIntroBanner(t, lang),
    aiIntro: buildAiIntro(t, lang, transformed.scrapedAt),
    blog: buildBlog(t, lang),
  };
}

/**
 * 会場ページ（本日分、/venue/:code）のモデル
 *
 * @param {unknown} todayJson - /api/races/today の応答
 * @param {number} venueCode - 1〜24
 * @param {{t: Function, lang?: string, today?: string, seriesRows?: object[]}} options - today は JST の日付、seriesRows は会場で絞った race_series
 */
export function buildVenueModel(
  todayJson,
  venueCode,
  { t, lang = DEFAULT_LANG, today, seriesRows = [] },
) {
  if (!Number.isInteger(venueCode) || venueCode < 1 || venueCode > 24) {
    throw new RangeError(`会場コードが 1〜24 の整数でない: ${venueCode}`);
  }
  assertTodayRacesJson(todayJson);
  const transformed = transformTodayRaces(todayJson);
  const races = racesByVenue(transformed).get(venueCode) || [];
  const venueName = venueNameOf(t, venueCode);
  const summary = venueSummaryLines(t, venueCode);
  const bannerSeries = meetBannerSeriesOf(races);
  const meet = bannerSeries && today ? seriesOfDate(seriesRows, today) : null;

  return {
    path: `/venue/${venueCode}`,
    lang,
    meta: getTodayVenuePageMeta(t, venueCode, races, lang),
    // 人の画面のパンくず（BreadcrumbList の JSON-LD に使う）
    breadcrumbItems: getTodayVenueBreadcrumbItems(t, venueCode, lang),
    heading: `🏁 ${venueName} ${t("venueRaceList.todayTitle")}`,
    // 見出しの直下の要約の1行目（直近1年の1コースの1着率）だけ。開催の有無に関係なく出す。
    // 2行目（決まり手）は人の 1200〜1439px で隠れる（#4367）ので bot に出さない（bot ⊆ 人の画面、オーナー 2026-12-09）
    summaryLines: summary ? [summary.course] : [],
    meetBannerEligible: Boolean(bannerSeries),
    meetBanner: meet
      ? {
          href: localizePath(`/venue/${venueCode}/meet/${meet.start_date}`, lang),
          name: bannerSeries.title
            ? `${bannerSeries.grade} ${bannerSeries.title}`
            : bannerSeries.grade,
          inProgress: t("venueMeetBanner.inProgress"),
          link: t("venueMeetBanner.link"),
        }
      : null,
    // 人の画面と同じく、0件なら「本日、このレース場での開催はありません」
    emptyText: races.length === 0 ? t("home.noRacesToday") : null,
    // 最下部の会場名の語を受ける節（人の VenueLead と同じ関数）。ja だけ
    lead: lang === "ja" ? venueLeadOf(venueName) : null,
    races: races.map((race) => {
      const gradeConfig = gradeConfigOf(race.raceGrade);
      const cancelled = isRaceCancelled(race);
      const raceId = getRaceId({ rawData: race });
      return {
        raceNumber: race.raceNo,
        // 人のレースカードの見出し（会場名と「9R」）
        venueName,
        raceLabel: raceNumberLabel(race.raceNo),
        gradeLabel: gradeConfig?.label ?? null,
        cancelledLabel: cancelled ? t("raceCard.cancelled") : null,
        deadline: race.startTime
          ? {
              label: t("home.deadline"),
              value: deadlineValueText(t, race.startTime),
            }
          : null,
        // 人のカードの「詳細を見る」の移動先（VenueRaceBlock と同じ raceDetailHref。ja は接頭辞なし）。
        // 注意度は人の deriveRaceCardState と同じく、公開中かつ中止でないときだけ見る（端末の内部確認の印は見ない）
        href: raceId
          ? raceDetailHref(
              localizePath(`/race/${raceId}`, lang),
              IN_CAUTION_PUBLIC && !cancelled ? race.inCaution : null,
            )
          : null,
      };
    }),
  };
}
