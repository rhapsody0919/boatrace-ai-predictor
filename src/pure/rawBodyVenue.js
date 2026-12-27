/**
 * 開催の無い日の会場ページ（/venue/N）の生の本文に足す部分（docs/design/raw-html-body/design.md §3・§4.4）。IO・時計なし。
 * 出すのは人の画面が開催の無い日にも出している物だけで、同じ訳のキーと値を使う（VenueRaceListPageView・VenueCharacteristicsCard・VenueLead）。
 * 攻略記事の節は出さない（記事の索引はディレクトリを読むので、関数への同梱＝vercel.json が要る）。
 */
import { nearVenuesByWater, venueCourse1Rank } from "./venueCourseFeature.js";
import { venueLeadOf } from "./venueLead.js";

const rate = (r) => r.toFixed(1); // 画面の formatRate と同じ桁
const count = (n) => n.toLocaleString("en-US");
const slashed = (d) => d.replaceAll("-", "/");

function courseSection({ t, venueCode, stats }) {
  const venue = stats.venues[venueCode];
  if (!venue) return null;
  const rank = venueCourse1Rank(stats.venues, venueCode);
  const key = { higher: "leadHigher", lower: "leadLower" }[venue.vsNational?.course1] ?? "leadPlain";
  const lead = t(`venueCharacteristics.${key}`, {
    venue: t(`venues.${venueCode}`),
    rate: rate(venue.courses.find((c) => c.course === 1).rate),
    rank: rank ? t(`venueCharacteristics.${rank.tied ? "rankTied" : "rank"}`, { rank: rank.rank, total: rank.total }) : "",
    national: rate(stats.national.courses.find((c) => c.course === 1).rate),
  }).replace(/<\/?nw>/g, ""); // 画面の折り返しの印
  const footnote = t("venueCharacteristics.footnote", {
    from: slashed(stats.from),
    to: slashed(stats.to),
    count: count(venue.races),
    nationalCount: count(stats.national.races),
  });
  const items = venue.courses.map((c) => ({ text: `${t("venueCharacteristics.courseLabel", { course: c.course })} ${t("venueCharacteristics.winRateColumn")} ${rate(c.rate)}%` }));
  return { heading: t("venueCharacteristics.sectionTitle", { venue: t(`venues.${venueCode}`) }), lead, items, note: footnote };
}

// 画面の決まり手の表（VenueTechniqueTable）と同じ5種・同じ列
function techniqueSection({ t, venueCode, stats }) {
  const venue = stats.venues[venueCode];
  if (!venue) return null;
  const items = ["nige", "sashi", "makuri", "makurizashi", "nuki"].map((slug) => ({
    text: `${t(`techniques.${slug}`)} ${t("venueCharacteristics.techniqueVenue")} ${rate(venue.techniques[slug].rate)}%・${t("venueCharacteristics.techniqueNational")} ${rate(stats.national.techniques[slug].rate)}%`,
  }));
  return { heading: t("venueCharacteristics.techniqueTitle"), items };
}

function waterSection({ t, venueCode, stats, profiles }) {
  const profile = profiles[venueCode];
  if (!profile) return null;
  const words = {
    water: t(`venueCharacteristics.waterType.${profile.waterType}`),
    tidal: t(profile.tidal ? "venueCharacteristics.tidalYes" : "venueCharacteristics.tidalNo"),
  };
  const near = nearVenuesByWater(stats.venues, profiles, venueCode);
  return {
    heading: t("venueCharacteristics.waterTitle"),
    lead: t("venueCharacteristics.waterText", words),
    note: near.length > 0 ? t("venueCharacteristics.nearTitle", words) : undefined,
    items: near.map((v) => ({ href: `/venue/${v.code}`, text: `${t(`venues.${v.code}`)} ${t("venueCharacteristics.nearRate", { rate: rate(v.rate) })}` })),
  };
}

/** 開催が無いと分かった会場のモデル。呼び手が「分からない」を渡さない（api/_lib/pageHtmlData.js の readVenueDay） */
export function withClosedVenue(model, { t, venueCode, stats, profiles }) {
  const lead = venueLeadOf(t(`venues.${venueCode}`));
  const sections = [
    courseSection({ t, venueCode, stats }),
    techniqueSection({ t, venueCode, stats }),
    waterSection({ t, venueCode, stats, profiles }),
    { heading: lead.title, lead: lead.text, items: [] },
  ].filter(Boolean);
  return { ...model, notice: t("home.noRacesToday"), sections, links: [{ href: "/", text: t("venueRaceList.backToVenues") }, ...model.links] };
}
