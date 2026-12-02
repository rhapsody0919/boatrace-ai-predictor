/**
 * /my 今日のボード（scene `my`）の部品の表（docs/design/my-dashboard/spec.md §2・§3）。
 *
 * React の部品は入れない（card id → 部品は src/components/my/partComponents.js）。
 * 表の外の card は indicatorLayout.js が「知らない card」として位置を保って残す。
 * 主語（subject）: none＝今日・☆の全部 / racer＝選手1人 / venue＝会場1つ / races＝今日のレース最大10
 * judgement: 見立て（龍神の判定）を含む部品。「結果を保証しない」を出す（ADR-0108 決定1）
 */
import { parseRaceId } from "./raceId.js";

export const MY_SCENE = "my";
export const PIN_LIMIT = 10;

export const MY_PARTS = Object.freeze({
  "my.upcomingDeadline": Object.freeze({ subject: "none", judgement: false }),
  "my.todayInCaution": Object.freeze({ subject: "none", judgement: true }),
  "my.favoriteRuns": Object.freeze({ subject: "none", judgement: false }),
  "my.formRanking": Object.freeze({ subject: "none", judgement: false }),
  "my.favoriteVenuesToday": Object.freeze({ subject: "none", judgement: false }),
  "my.gradeRacesToday": Object.freeze({ subject: "none", judgement: false }),
  "my.venuesToday": Object.freeze({ subject: "none", judgement: false }),
  "racer.courseStats": Object.freeze({ subject: "racer", judgement: false }),
  "venue.courseFirstRate": Object.freeze({ subject: "venue", judgement: false }),
  "race.pins": Object.freeze({ subject: "races", judgement: false }),
});

/** 保存が無い・壊れた・新しい版の人の既定の6つ（spec §2、オーナー 2026-12-02。☆の要らない部品を上に・縦に長い今日の開催は末） */
export const MY_DEFAULT_ITEMS = Object.freeze(
  [
    "my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.favoriteRuns", "my.formRanking", "my.venuesToday",
  ].map((card) =>
    Object.freeze({ card }),
  ),
);

/** card の改名（旧 id → 新 id）。保存の中の id は消さずに読み替える（ADR-0108 決定2） */
export const MY_ALIASES = Object.freeze({});

const isKnown = (card) => Object.hasOwn(MY_PARTS, card);
const isRaceIdList = (v) =>
  Array.isArray(v) &&
  v.length >= 1 &&
  v.length <= PIN_LIMIT &&
  new Set(v).size === v.length &&
  v.every((id) => parseRaceId(id) !== null);

/** params の検め。主語が要らない部品は params が無いか空 */
function isValid(item) {
  const part = MY_PARTS[item.card];
  const p = item.params;
  if (part.subject === "none") return p === undefined || (p !== null && typeof p === "object" && Object.keys(p).length === 0);
  if (p === null || typeof p !== "object") return false;
  if (part.subject === "racer") return Number.isInteger(p.racerId) && p.racerId > 0;
  if (part.subject === "venue") return Number.isInteger(p.venueCode) && p.venueCode >= 1 && p.venueCode <= 24;
  return isRaceIdList(p.raceIds);
}

/** 同じ part と同じ主語は1つまで。気になるレースは部品1つ（中のレースは raceIds） */
function subjectKey(item) {
  const part = MY_PARTS[item.card];
  if (part.subject === "racer") return `${item.card}:${item.params.racerId}`;
  if (part.subject === "venue") return `${item.card}:${item.params.venueCode}`;
  return item.card;
}

/** JST の今日より前のレースを落とした item（全部落ちたら null） */
function keepTodayOrLater(item, today) {
  if (MY_PARTS[item.card].subject !== "races") return item;
  const raceIds = item.params.raceIds.filter((id) => parseRaceId(id).date >= today);
  if (raceIds.length === 0) return null;
  return raceIds.length === item.params.raceIds.length ? item : { ...item, params: { ...item.params, raceIds } };
}

/** indicatorLayout.js に渡す表 */
export const MY_CATALOG = Object.freeze({
  defaults: MY_DEFAULT_ITEMS,
  aliases: MY_ALIASES,
  isKnown,
  isValid,
  subjectKey,
  pruneItem: keepTodayOrLater,
  drawItem: keepTodayOrLater,
});
