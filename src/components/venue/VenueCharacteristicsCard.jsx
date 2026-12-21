/**
 * VenueCharacteristicsCard - 会場ページの「<会場>のコース別成績と特徴（直近1年）」の節
 *
 * 出走表の後に開いた状態で出す（BOA-1687 GS02 V1。以前は次の発走の直上で畳んでいた。BOA-1189・BOA-546）。
 * 直近1年の進入コース別の1着率の表、全レースのうちの決まり手の割合、水面（公式の場データ）を出す。
 * 数字は見出しの直下の要約2行（VenueSummaryLines）と同じ静的な値（src/data/venueSummaryStats.js、月1回作る）で、
 * 期間の文字列も要約と同じ venueSummaryPeriod で組む（同じ指標を違う期間で並べない）。
 * 下の「もっと詳しく」は過去90日・枠番別の2連率・3連率と、勝ったときの決まり手（VenueCharacteristicsDetails）。
 * /venue は TRANSLATED_PATHS 対象のため、文言は i18n キー経由
 */
import { Trans, useTranslation } from "react-i18next";
import { Link, useInRouterContext } from "react-router-dom";
import { blogPosts } from "../../data/blogPosts";
import { VENUE_SUMMARY_STATS } from "../../data/venueSummaryStats";
import {
  VENUE_WATER_PROFILES,
  venueWaterProfile,
} from "../../data/venueWaterProfiles";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import {
  nearVenuesByWater,
  venueCourse1Rank,
  venueFeatureArticle,
} from "../../pure/venueCourseFeature";
import { VENUE_GUIDE_CATEGORY } from "../../pure/venueGuideArticles";
import {
  VENUE_COURSE_SECTION_ID,
  venueCourseTableRows,
} from "../../pure/venueCourseTableRows";
import {
  formatCount,
  formatRate,
  venueSummaryPeriod,
} from "../../utils/venueSummary";
import { getVenueBlogId } from "../../utils/venueUtils";
import VenueCharacteristicsDetails from "./VenueCharacteristicsDetails";
import VenueCourseTable from "./VenueCourseTable";
import VenueTechniqueTable from "./VenueTechniqueTable";
import VenueTideSection from "./VenueTideSection";
import VenueWindSection from "./VenueWindSection";
import TermHintButton from "../race/TermHintButton";
import MyAddPartButton from "../my/MyAddPartButton.jsx";
import "./VenueCharacteristicsCard.css";

// 水面（水質と干満差）。公式の場データ（src/data/venueWaterProfiles.js）
function waterText(t, venueCode) {
  const profile = venueWaterProfile(venueCode);
  if (!profile) return null;
  return t("venueCharacteristics.waterText", {
    water: t(`venueCharacteristics.waterType.${profile.waterType}`),
    tidal: t(
      profile.tidal
        ? "venueCharacteristics.tidalYes"
        : "venueCharacteristics.tidalNo",
    ),
  });
}


function rankText(t, rank) {
  if (!rank) return null;
  return t(
    rank.tied
      ? "venueCharacteristics.rankTied"
      : "venueCharacteristics.rank",
    { rank: rank.rank, total: rank.total },
  );
}

// 見出しの直下で、1コースの1着率を数字で答える1文。高い・低いは全国との差が偶然の幅を超えた会場だけ（vsNational.course1）
function CourseLead({ t, venueCode, venue, national, rank }) {
  const dir = venue.vsNational?.course1 ?? null;
  const key = { higher: "leadHigher", lower: "leadLower" }[dir] ?? "leadPlain";
  return (
    <p className="venue-characteristics-lead" data-testid="venue-course-lead">
      <Trans
        t={t}
        i18nKey={`venueCharacteristics.${key}`}
        values={{
          venue: t(`venues.${venueCode}`),
          rate: formatRate(venue.courses.find((c) => c.course === 1).rate),
          rank,
          national: formatRate(national.courses.find((c) => c.course === 1).rate),
        }}
        components={{ nw: <span className="venue-characteristics-nowrap" /> }}
      />
    </p>
  );
}

// 画面では <Link>（SPA の中の移動）。Router の外で描く検査（verify-sns-setsu-kiryoku-short）では <a>（Link は Router を要る）
function SectionLink({ to, ...rest }) {
  return useInRouterContext() ? <Link to={to} {...rest} /> : <a href={to} {...rest} />;
}

// 水面の行の直後: 同じ水面で1コースの1着率が近い会場（最大3）と、その会場の記事（ja だけ。記事は ja のメタデータ）
function WaterNeighbors({ t, i18n, venueCode, profile }) {
  const localize = useLocalizedPath();
  const near = nearVenuesByWater(
    VENUE_SUMMARY_STATS.venues,
    VENUE_WATER_PROFILES,
    venueCode,
  );
  const venueName = t(`venues.${venueCode}`);
  const article =
    i18n.language === "ja"
      ? venueFeatureArticle(
          blogPosts.filter(
            (p) =>
              p.category === VENUE_GUIDE_CATEGORY &&
              p.tags.includes(venueName),
          ),
          getVenueBlogId(venueCode),
        )
      : null;
  if (near.length === 0 && !article) return null;
  return (
    <div className="venue-characteristics-near" data-testid="venue-course-near">
      {near.length > 0 && (
        <>
          <p className="venue-characteristics-near__title">
            {t("venueCharacteristics.nearTitle", {
              water: t(`venueCharacteristics.waterType.${profile.waterType}`),
              tidal: t(
                profile.tidal
                  ? "venueCharacteristics.tidalYes"
                  : "venueCharacteristics.tidalNo",
              ),
            })}
          </p>
          <div className="venue-characteristics-near__grid">
            {near.map((v) => (
              <SectionLink
                key={v.code}
                to={localize(`/venue/${v.code}`)}
                className="venue-characteristics-near__card"
                data-testid="venue-course-near-venue"
              >
                <b translate="no">{t(`venues.${v.code}`)} ›</b>
                <small>
                  {t("venueCharacteristics.nearRate", { rate: formatRate(v.rate) })}
                </small>
              </SectionLink>
            ))}
          </div>
        </>
      )}
      {article && (
        <p className="venue-characteristics-near__article">
          <SectionLink to={`/blog/${article.id}`} data-testid="venue-course-article">
            {t(
              article.kind === "wind"
                ? "venueCharacteristics.articleWind"
                : "venueCharacteristics.articleGuide",
              { venue: venueName },
            )}
          </SectionLink>
        </p>
      )}
    </div>
  );
}

// 直近1年の脚注は、1年の表の直後・過去90日の「もっと詳しく」より上に置く（90日の説明に読ませない）
function YearFootnote({ t, venue, national, period }) {
  return (
    <p className="venue-characteristics-footnote">
      {t("venueCharacteristics.footnote", {
        count: formatCount(venue.races),
        nationalCount: formatCount(national.races),
        from: period.from,
        to: period.to,
      })}
    </p>
  );
}

// showDetails: 下の「艇番で見ると（過去90日）」を出すか。レース詳細の会場タブは枠番別傾向と重なるので出さない
export default function VenueCharacteristicsCard({ venueCode, today = null, showDetails = true }) {
  const inRouter = useInRouterContext();
  const { t, i18n } = useTranslation();
  const venue = VENUE_SUMMARY_STATS.venues[venueCode];
  const national = VENUE_SUMMARY_STATS.national;
  const rows = venueCourseTableRows(venue, national);
  if (!rows) return null;
  const period = venueSummaryPeriod();
  const water = waterText(t, venueCode);
  const rank = rankText(
    t,
    venueCourse1Rank(VENUE_SUMMARY_STATS.venues, venueCode),
  );

  return (
    <section
      id={VENUE_COURSE_SECTION_ID}
      className="venue-characteristics-card"
      data-testid="venue-course-section"
      aria-labelledby={`${VENUE_COURSE_SECTION_ID}-title`}
    >
      <div className="venue-hud-scanbar" aria-hidden="true" />
      <h2 id={`${VENUE_COURSE_SECTION_ID}-title`}>
        {t("venueCharacteristics.sectionTitle", {
          venue: t(`venues.${venueCode}`),
        })}
        {/* 集計期間の案B（plan.md §14、オーナー 2026-11-30）: 「?」は期間の呼び名（直近1年）の横に置き、
            日付の範囲と読み方は吹き出しの中。下の行は母数だけ（visual-designer 11/30: 選手ページとそろえる） */}
        <TermHintButton
          termKey="venueCourseSection"
          period={t("venueCharacteristics.periodRange", {
            from: period.from,
            to: period.to,
          })}
          // 脚注の読み方（順位の偶然の幅・2〜6コース・過去の集計の断り）は画面に1行ずつ並べず「?」の中（オーナー 12/15、plan.md §14）
          explanation={`${t("termHints.venueCourseSection")} ${t("venueCharacteristics.footnoteMore")}`}
        />
      </h2>
      {/* 「＋マイボードに足す」（/my の spec §4、T5b）。公開（MY_DASHBOARD_PUBLIC）までと ja 以外は何も描かない。
          Router の外で描く検査（verify-sns-setsu-kiryoku-short）では出さない（ボタンは useNavigate を要る） */}
      {inRouter && <MyAddPartButton card="venue.courseFirstRate" params={{ venueCode }} entry="venue_page" />}
      <CourseLead
        t={t}
        venueCode={venueCode}
        venue={venue}
        national={national}
        rank={rank}
      />
      <p
        className="venue-characteristics-period"
        data-testid="venue-course-period"
      >
        {t("venueCharacteristics.periodShort", {
          races: formatCount(venue.courseRaces),
          nationalRaces: formatCount(national.courseRaces),
        })}
      </p>
      {/* 768px 以上で「進入コース別｜決まり手」の2列（下の「艇番で見ると」の中と同じ組み方）。G3 の点検 2026-11-26 */}
      <div className="venue-characteristics-pair">
        <div>
          <h3 className="venue-characteristics-subtitle">
            {t("venueCharacteristics.courseTitle")}
          </h3>
          <VenueCourseTable t={t} rows={rows} course1Rank={rank} />
        </div>
        <div>
          <VenueTechniqueTable t={t} venue={venue} national={national} />
        </div>
      </div>
      {/* 直近1年の脚注は2つの表の直後（下の水面・潮と成績は期間が違うので、その後に置くと潮の集計の説明に読める。ファン評価 12/4） */}
      <YearFootnote t={t} venue={venue} national={national} period={period} />
      {/* 風の区分ごとの1コースの1着率（id="wind"。期間は 2020/2〜で、上の直近1年の表と違うので脚注の後。会場の特徴のレーン 12/6） */}
      {/* 今日の風の1行と行の印は本日のページだけ（today は本日だけ渡る） */}
      <VenueWindSection venueCode={venueCode} date={today?.date ?? null} />

      {water && (
        <>
          <h3 className="venue-characteristics-subtitle">
            {t("venueCharacteristics.waterTitle")}
          </h3>
          <p className="venue-characteristics-water">{water}</p>
          <WaterNeighbors
            t={t}
            i18n={i18n}
            venueCode={venueCode}
            profile={venueWaterProfile(venueCode)}
          />
          {/* 干満差のある会場だけ「潮と成績」（無い会場は何も出さない。水面の行の「干満差はなし」で足りる） */}
          <VenueTideSection venueCode={venueCode} today={today} />
        </>
      )}

      {showDetails && <VenueCharacteristicsDetails venueCode={venueCode} />}
    </section>
  );
}
