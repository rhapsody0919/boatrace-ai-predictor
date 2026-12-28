/**
 * トップの生の HTML の本文に、人の画面が時刻に依らず出している物を足す（docs/design/raw-html-body/design.md §12.1）。IO・時計なし。
 * 並びは画面の順: 会場の一覧（VenueGridSections）→ 朝の AI予想の件数（元のモデル）→ 何のサイトかの説明とデータの入口（HomeAiIntro）。
 * 締切の近いレースの節は時刻で古くなるので入れない。会場の一覧は開催中の会場だけ。
 * 会場の「次のレース」は HTML を作った時点の nowHHMM で決める（画面の会場カードと同じ findNextRaceBy）。CDN に残る間の古さは api/_lib/pageHtml.js の s-maxage で詰める。
 */
import { HOME_DATA_GUIDE } from "./homeDataGuide.js";
import { findNextRaceBy } from "./upcomingDeadlineRaces.js";

/** 画面の getVenueSeriesDayLabel（src/utils/seriesDayLabel.js）と同じ判定。pure からは utils を読めない（verify-page-html-top が本文ごと照らす） */
function seriesDayOf(races, t) {
  if (races.every((r) => r.cancelled)) return null;
  const day = races.find((r) => r.series_day != null)?.series_day ?? null;
  if (day === 1) return t("raceDetailPage.seriesDayFirst");
  if (races.some((r) => r.is_final_day === true)) return t("raceDetailPage.seriesDayFinal");
  return Number.isInteger(day) && day > 1 ? t("raceDetailPage.seriesDayNth", { day }) : null;
}

/** 画面の会場カードの下の段（VenueStatus）と同じ字。次のレースがある間は「次 8R 12:10」、無ければ終了か中止 */
function statusOf(t, races, next) {
  if (next) return [t("venueGrid.nextRace", { race: next.race_number }), next.startTime].filter(Boolean).join(" ");
  return t(races.every((r) => r.cancelled) ? "venueGrid.allCancelled" : "venueGrid.allFinished");
}

/** 1会場の1行。グレードと節名は画面のカードと同じく先頭レースの値。日目は画面と同じく次のレースがあるときだけ */
function venueItem(t, code, races, nowHHMM) {
  const next = findNextRaceBy(races.map((r) => ({ ...r, startTime: r.start_time })), nowHHMM, (r) => r.cancelled);
  const day = next ? seriesDayOf(races, t) : null;
  const text = [t(`venues.${code}`), races[0].grade, races[0].title, day, statusOf(t, races, next)].filter(Boolean).join(" ");
  return { href: `/venue/${code}`, text, hidden: false };
}

function venueSection(t, rows, nowHHMM) {
  const sorted = [...(rows ?? [])].sort((a, b) => a.venue_code - b.venue_code || a.race_number - b.race_number);
  const codes = [...new Set(sorted.map((r) => r.venue_code))];
  if (codes.length === 0) return null;
  return { heading: t("venueGrid.title"), items: codes.map((code) => venueItem(t, code, sorted.filter((r) => r.venue_code === code), nowHHMM)) };
}

/**
 * @param {ReturnType<import("./rawBody.js").buildRawBodyModel>} model
 * @param {{rows: {venue_code: number, race_number: number, start_time: string|null, cancelled: boolean, grade: string|null, title: string|null,
 *   series_day: number|null, is_final_day: boolean|null}[]|null, t: (key: string, params?: object) => string, nowHHMM: string}} input rows は今日の全場の races（読めなければ null）
 */
export function withTopScreen(model, { rows, t, nowHHMM }) {
  if (!/^\d{2}:\d{2}$/.test(nowHHMM)) throw new Error(`rawBodyTop: nowHHMM が HH:MM でない: ${nowHHMM}`);
  const about = { heading: t("home.aiIntro.title"), lead: t("home.aiIntro.lead"), note: t("home.aiIntro.method"), items: [] };
  const entries = {
    heading: HOME_DATA_GUIDE.title,
    lead: HOME_DATA_GUIDE.lead,
    items: [
      ...HOME_DATA_GUIDE.items.map((item) => ({ href: item.href, text: item.label })),
      { href: "/accuracy", text: t("home.aiIntro.accuracyLink") },
      { href: "/blog", text: t("home.viewAllPosts") },
    ],
  };
  const sections = [venueSection(t, rows, nowHHMM), ...model.sections, about, entries].filter(Boolean);
  return { ...model, sections };
}
