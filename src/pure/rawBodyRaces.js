/**
 * 朝の AI予想が出る前の生の HTML の本文（/today・/venue/N）に、人の画面がその時間に出している物を足す。IO・時計なし。
 * 会場: 節名と各レースの締切予定時刻、画面の一覧の後の節（コース別・水面・会場の説明。開催の無い日の節と同じ）。
 * /today: 日付と AI予想の待ちの文。画面の /today に会場の一覧は無いので置かない（ADR-0089 決定3）。会場数・レース数は画面の出所（朝の一覧の表）が違うので出さない
 */
import { PICKS_BEFORE_READY, PICKS_HEADING, PICKS_NONE } from "./todayAiPicks.js";
import { withClosedVenue } from "./rawBodyVenue.js";
import { splitJstDate } from "./jstDate.js";

const raceItem = (t, race) => {
  const label = race.cancelled ? t("venuePcRail.cancelled") : race.start_time ? `${t("home.deadline")} ${race.start_time}` : "";
  return { href: `/race/${race.race_id}`, text: [`${race.race_number}R`, label].filter(Boolean).join(" "), hidden: false };
};

function withVenueRaces(model, { rows, t, venueCode, stats, profiles }) {
  const own = rows
    .filter((r) => r.venue_code === venueCode && typeof r.race_id === "string" && Number.isInteger(r.race_number))
    .sort((a, b) => a.race_number - b.race_number);
  if (own.length === 0) return model;
  const heading = [own[0].grade, own[0].title].filter(Boolean).join(" ") || t("venueRaceList.title");
  // 開催の無い日の節と戻るリンクをそのまま使い、「開催はありません」の文だけ外す
  const { notice: _noRaces, ...rest } = withClosedVenue(model, { t, venueCode, stats, profiles });
  return { ...rest, sections: [{ heading, items: own.map((r) => raceItem(t, r)) }, ...rest.sections] };
}

/**
 * @param {ReturnType<import("./rawBody.js").buildRawBodyModel>} model
 * @param {{rows: {race_id: string, venue_code: number, race_number: number, start_time: string|null, cancelled: boolean, grade: string|null, title: string|null}[],
 *   t: (key: string, params?: object) => string, venueCode?: number, date: string, beforeReady: boolean, stats: object, profiles: object}} input rows は今日の全場の races
 */
export function withDayRaces(model, { date, beforeReady, ...venue }) {
  if (model.kind === "venue") return withVenueRaces(model, venue);
  const { month, day, weekday } = splitJstDate(date);
  const waiting = { heading: PICKS_HEADING, lead: beforeReady ? PICKS_BEFORE_READY : PICKS_NONE, items: [] };
  return { ...model, notice: `${month}月${day}日（${weekday}）`, sections: [waiting] };
}
