/**
 * /my 今日のボード（scene `my`）の部品の表（docs/design/my-dashboard/spec.md §2・§3）。
 *
 * React の部品は入れない（card id → 部品は src/components/my/partComponents.js）。
 * 表の外の card は indicatorLayout.js が「知らない card」として位置を保って残す。
 * 主語（subject）: none＝今日・☆の全部 / racer＝選手1人 / venue＝会場1つ / races＝今日のレース最大10
 * judgement: 見立て（龍神の判定）を含む部品。「結果を保証しない」を出す（ADR-0108 決定1）
 */
import { parseRaceId } from "./raceId.js";
import { addItem, itemKey, pruneItems, removeItem } from "./indicatorLayout.js";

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
  "my.venueTrendToday": Object.freeze({ subject: "none", judgement: false }),
  "racer.courseStats": Object.freeze({ subject: "racer", judgement: false }),
  "racer.rank": Object.freeze({ subject: "racer", judgement: false }),
  "racer.meetStanding": Object.freeze({ subject: "racer", judgement: false }),
  "racer.periodTrend": Object.freeze({ subject: "racer", judgement: false }),
  "racer.recentRuns": Object.freeze({ subject: "racer", judgement: false }),
  "racer.form": Object.freeze({ subject: "racer", judgement: false }),
  "racer.news": Object.freeze({ subject: "racer", judgement: false }),
  "venue.courseFirstRate": Object.freeze({ subject: "venue", judgement: false }),
  "venue.technique": Object.freeze({ subject: "venue", judgement: false }),
  "venue.wind": Object.freeze({ subject: "venue", judgement: false }),
  "venue.meetMotors": Object.freeze({ subject: "venue", judgement: false }),
  "venue.meet": Object.freeze({ subject: "venue", judgement: false }),
  "race.pins": Object.freeze({ subject: "races", judgement: false }),
  // 今日のデータ一覧（/today の節。ja だけ）。主語は今日全体
  "my.digestNige": Object.freeze({ subject: "none", judgement: false }),
  "my.digestMakuri": Object.freeze({ subject: "none", judgement: false }),
  "my.digestNigashi": Object.freeze({ subject: "none", judgement: false }),
  // 新人（水神祭＝デビュー後の初1着。ja だけ）
  "my.suijinsai": Object.freeze({ subject: "none", judgement: false }),
  // AI予想（種類ごとに別の部品。既定の並びには入れず、足す板から。ja だけ）。断り（結果を保証しない・20歳以上）は部品の中が持つので judgement は false
  "my.aiOuterAlert": Object.freeze({ subject: "none", judgement: false }),
  "my.aiRookie": Object.freeze({ subject: "none", judgement: false }),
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

/**
 * 「＋気になる」（レース詳細のタブの上、spec §4・screens §4）の書く操作: 生の items → { items, result }。
 * result: "added"（加えた。部品が無ければ部品ごと）・"removed"（外した。最後の1つなら部品ごと）・
 * "limit"（10件まで）・"invalid"（今日のレースでない）。
 * 書くのは呼び手（useIndicatorLayout の writeLayout）。過ぎたレースは pruneItems で落としてから数える
 */
export function togglePinItems(items, raceId, today) {
  const parsed = parseRaceId(raceId);
  if (!parsed || parsed.date !== today) return { items, result: "invalid" };
  const base = pruneItems(items ?? MY_CATALOG.defaults, MY_CATALOG, today);
  const at = base.findIndex((it) => it.card === "race.pins" && isValid(it));
  if (at < 0) {
    const added = addItem(base, { card: "race.pins", params: { raceIds: [raceId] } }, MY_CATALOG, today);
    return { items: added.items, result: added.result === "added" ? "added" : "limit" };
  }
  const ids = base[at].params.raceIds;
  if (ids.includes(raceId)) {
    const rest = ids.filter((id) => id !== raceId);
    const next = rest.length === 0 ? base.filter((_, i) => i !== at)
      : base.map((it, i) => (i === at ? { ...it, params: { ...it.params, raceIds: rest } } : it));
    return { items: next, result: "removed" };
  }
  if (ids.length >= PIN_LIMIT) return { items: base, result: "limit" };
  return { items: base.map((it, i) => (i === at ? { ...it, params: { ...it.params, raceIds: [...ids, raceId] } } : it)), result: "added" };
}

/** 生の items にそのレースが入っているか（ボタンの「✓ 気になる」の表示） */
export const isPinned = (items, raceId) =>
  (items ?? []).some((it) => it.card === "race.pins" && Array.isArray(it.params?.raceIds) && it.params.raceIds.includes(raceId));

/**
 * 選手・会場のページの「＋マイボードに足す」（spec §4、T5b）の書く操作: 生の items → { items, result }。
 * 無ければ足す（保存が無い人は既定の上に足す）、あれば外す。result: "added"・"removed"・"invalid"
 */
export function toggleSubjectItems(items, item, today) {
  const added = addItem(items, item, MY_CATALOG, today);
  if (added.result !== "exists") return added;
  return removeItem(added.items, itemKey(item, MY_CATALOG), MY_CATALOG, today);
}

/** 描く items にその部品と主語があるか（ボタンの「✓ マイボードに入っている」の表示） */
export const hasSubjectItem = (items, item) => {
  const key = itemKey(item, MY_CATALOG);
  return (items ?? []).some((it) => itemKey(it, MY_CATALOG) === key);
};

/** 形の見本の棒の高さ（%）。「部品を足す」の板と既定の帯の見本で、中身の図の形を静止画で示す（screens §3） */
export const MY_PART_PICS = Object.freeze({
  "my.upcomingDeadline": [40, 60, 50, 70],
  "my.todayInCaution": [80, 50, 30],
  "my.gradeRacesToday": [70, 50, 60],
  "my.formRanking": [90, 75, 60, 50, 40],
  "my.venuesToday": [50, 50, 50, 50, 50, 50],
  "my.venueTrendToday": [67, 38, 100, 50],
  "race.pins": [30, 70, 50],
  "my.favoriteRuns": [60, 40, 70],
  "my.favoriteVenuesToday": [60, 40, 80],
  "racer.courseStats": [90, 50, 40, 30, 20, 10],
  "racer.rank": [10, 30, 70, 90, 60, 30],
  "racer.meetStanding": [90, 80, 70, 60, 40, 30, 20],
  "racer.periodTrend": [50, 60, 55, 70, 65, 80],
  "racer.recentRuns": [60, 30, 50, 20, 70, 40],
  "racer.form": [40, 50, 60, 75, 90],
  "racer.news": [80, 50, 80, 50],
  "venue.courseFirstRate": [95, 35, 25, 20, 12, 6],
  "venue.technique": [90, 30, 40, 25, 12],
  "venue.wind": [60, 50, 65, 55, 40],
  "venue.meetMotors": [90, 70, 55, 40, 30],
  "venue.meet": [90, 75, 60, 50, 40],
  "my.digestNige": [85, 80, 75, 70],
  "my.digestMakuri": [32, 26, 12, 8],
  "my.digestNigashi": [77, 74, 60, 50],
  "my.suijinsai": [70, 55, 40],
  "my.aiOuterAlert": [80, 65, 50, 40],
  "my.aiRookie": [30, 45, 40, 60],
});

/** 足す板（今日のボード）のまとまり。題の横の札の名前にも使う（myBoard.add.group.<key>・myBoard.tag.today.<key>） */
export const MY_ADD_GROUPS = [
  { key: "today", cards: ["my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.formRanking", "my.venuesToday", "my.venueTrendToday", "race.pins"] },
  { key: "racers", cards: ["my.favoriteRuns", "racer.courseStats", "racer.rank", "racer.meetStanding", "racer.periodTrend", "racer.recentRuns", "racer.form", "racer.news"] },
  { key: "venues", cards: ["my.favoriteVenuesToday"] },
  // 会場の進入コース別1着率は☆が無くても24会場から選べるので、「☆の会場」の下に置かない（ファン評価 T4c-3 P2）
  { key: "venueData", cards: ["venue.courseFirstRate", "venue.technique", "venue.wind", "venue.meetMotors", "venue.meet"] },
  // AI予想は種類ごとに別の部品で、既定の並びに入れない。ja だけ（下の AI_GROUP）
  // 今日のデータ一覧の3節（/today 由来。元の画面が ja だけなので ja だけ）
  { key: "digest", cards: ["my.digestNige", "my.digestMakuri", "my.digestNigashi"] },
  // 新人の水神祭（デビュー後の初1着。公式の用語でなく ja だけ）
  { key: "rookie", cards: ["my.suijinsai"] },
  { key: "ai", cards: ["my.aiOuterAlert", "my.aiRookie"] },
];

/** 今日のボードの部品が入っているまとまりの key（題の横の札）。まとまりに無い部品は null */
export const todayGroupOf = (card) => MY_ADD_GROUPS.find((g) => g.cards.includes(card))?.key ?? null;
