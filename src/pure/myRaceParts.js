/**
 * /my のレースボード（scene `myRace`）の部品の表（docs/design/my-dashboard/race-board.md §3・§5）。
 *
 * items は card の id だけで params を持たない（どのレースにも同じ並びを当てる）。キーは boatai-user:layout:myRace で、
 * レース詳細の「自分の出走表」（scene `race`）と分ける。React の部品は入れない。
 */
import { parseRaceId } from "./raceId.js";

export const MY_RACE_SCENE = "myRace";

/** 部品（card の id）の名の訳のキー。足す板・題・案内文が同じ名を引く */
export const raceNameKey = (card) => `myBoard.raceParts.${card.replaceAll(".", "_")}`;

/** 部品の id（race-board.md §3 の表の順。足す板のまとまり: 直前・直近／選手の期別／今節／モーター／想定コース） */
export const MY_RACE_CARDS = Object.freeze([
  "myRace.before", "myRace.before.start", "myRace.before.water", "myRace.recent10",
  "myRace.period.winRate", "myRace.period.top2Rate", "myRace.period.top3Rate", "myRace.period.avgSt",
  "myRace.meet.st", "myRace.meet.score", "myRace.meet.rank",
  "myRace.motor.top2Rate", "myRace.motor.top3Rate",
  "myRace.bet.similarTop", "myRace.bet.manshu", "myRace.bet.ticket",
  "myRace.course.firstRate", "myRace.course.top2Rate", "myRace.course.top3Rate", "myRace.course.avgSt",
  // 出走表。選んだ行（indicators）は isValid が見ない欄で、壊れた値は myEntryRows.js が「全部の行」として読む
  "myRace.entryTable",
  // 枠別・コース別の切り替え（[1着率｜2連率｜3連率｜平均ST]）。選びは item の view に残る。上の4つは切り替えの無い個別
  "myRace.course.stats",
  // 期別の切り替え（[勝率｜2連率｜3連率｜平均ST]）。選びは item の view。period の個別の4つは切り替えの無い表
  "myRace.period.trend",
  // モーターの切り替え（[2連率｜3連率]）。選びは item の view
  "myRace.motor.trend",
  "myRace.odds",
  // レース詳細の部品（1号艇のまくられ・差され／逃げシミュレーション／進入の割合・前付け／会場×枠番の傾向／ピットレポート）。足す板から、既定の並びには入れない
  "myRace.nige.loss", "myRace.nige.sim", "myRace.entry.course", "myRace.venue.tendency", "myRace.pit.report",
  // AI予想（種類ごとに別の部品。既定の並びには入れず足す板から。ja だけ）
  "myRace.ai.finish", "myRace.ai.firstSecond", "myRace.ai.alert",
]);

/** 保存が無い人の既定の4つ（オーナー 2026-12-01: 直前情報 → 期別の勝率 → 今節の得点率と準優の目安 → モーター2連率） */
export const MY_RACE_DEFAULT_ITEMS = Object.freeze(
  ["myRace.before", "myRace.period.winRate", "myRace.meet.score", "myRace.motor.top2Rate"].map((card) => Object.freeze({ card })),
);

const KNOWN = new Set(MY_RACE_CARDS);
const keep = (item) => item;

/** indicatorLayout.js に渡す表。params は無いか空だけ（主語はレースで、URL の ?race= が決める） */
export const MY_RACE_CATALOG = Object.freeze({
  defaults: MY_RACE_DEFAULT_ITEMS,
  aliases: Object.freeze({}),
  isKnown: (card) => KNOWN.has(card),
  isValid: (item) => item.params === undefined || (item.params !== null && typeof item.params === "object" && Object.keys(item.params).length === 0),
  subjectKey: (item) => item.card,
  pruneItem: keep,
  drawItem: keep,
});

/**
 * URL の ?race= を検める → raceId か null。parseRaceId は存在しない日（2026-02-31 等）も通すので、暦の上の日も確かめる
 * （race-board.md §2）。読めない id は呼び手が今日のボードに戻して知らせる
 */
export function readRaceParam(raw) {
  const parsed = parseRaceId(raw);
  if (!parsed) return null;
  const [y, m, d] = parsed.date.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  if (day.getUTCFullYear() !== y || day.getUTCMonth() !== m - 1 || day.getUTCDate() !== d) return null;
  return raw;
}

/**
 * my_open・my_race_open の my_parts_count（spec §6）: 既定・編集できない保存は default、ほかは並びの数の区分。
 * 今日とレースの2つのタブで同じ区切りを使う
 */
const EDITABLE = new Set(["default", "saved", "empty"]);
export function myPartsCount(status, n) {
  if (!EDITABLE.has(status) || status === "default") return "default";
  if (n === 0) return "0";
  if (n <= 2) return "1-2";
  return n <= 5 ? "3-5" : "6+";
}
