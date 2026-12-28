/**
 * トップの「まもなく締切のレース」の節（PV09 T1・案 B、BOA-1690）の行を選ぶ純関数。
 *
 * 人のトップ（UpcomingDeadlineRaces.jsx）と、ボット向けのトップ（botPageModel.js の buildTopModel）の両方が使う。
 * 材料は getRaces()（/api/races/today）の今の応答だけ。新しい DB の読み・API は足さない。
 * Node から import するため、ブラウザ専用の依存を持ち込まない。import は拡張子付きで書く。
 * 試験: scripts/tests/upcomingDeadlineRaces.test.js（新しい置き場は src/pure。src/utils に新しいファイルを足さない）
 * src/pure は根の外を import できない（verify-pure-imports）。中止・グレード・選手名の判定は src/utils の部品を
 * 呼び出し側から parts で受ける。人とボットは src/utils/raceListDisplay.js の pickUpcomingDeadlineRaces から同じ部品で呼ぶ
 */
import { getRaceId } from "./raceId.js";
import { isFinalStage } from "./raceStageConfig.js";

/** 節に出す行の上限（PC は全部、3列×2段） */
export const UPCOMING_MAX_ROWS = 6;
/** スマホで「もっと見る」を押す前に見せる行の数 */
export const UPCOMING_MOBILE_VISIBLE = 3;
/** 「もっと見る」のボタンに名前を出す、隠れた行の会場の数 */
export const UPCOMING_MORE_VENUE_NAMES = 2;

const HHMM = /^\d{2}:\d{2}$/;

// 1号艇（waku 1）。欠場・出走表の前で名前が無ければ null（選手名を出さない）
function boat1Of(race, splitRacerName) {
  const racer = (race.racers || []).find((r) => Number(r?.waku) === 1);
  const name = splitRacerName(racer?.name).join(" ");
  if (!name) return null;
  return { name, rank: racer.rank || null };
}

/**
 * 締切予定が nowHHMM（JST の HH:MM）より後のレースを、近い順に最大 max 行
 *
 * 締切を過ぎた行・中止・startTime の欠けた行は入れない。同じ時刻は会場コード → レース番号の順。
 * cautionHigh はイン崩れ注意度の段が「高」の行だけ真（段は朝の生成が保存した値をそのまま使う）。
 * 札を出すかは呼び出し側が機能の公開の状態（featureFlags）で決める
 *
 * @param {{placeCd: number, races?: object[]}[]} venuesData - transformTodayRaces の data
 * @param {string|null} nowHHMM
 * today を渡すと date が今日（JST）より前の行は除く（options.today。省略時は日付を見ない）
 * @param {{max?: number, isRaceCancelled: (race: object) => boolean, gradeConfigOf: (raceGrade: unknown) => {label: string, color: string}|null,
 *   splitRacerName: (name: unknown) => string[]}} parts - 中止の判定・グレードの表示・選手名の分け方（src/utils の部品）
 * @returns {{raceId: string, venueCode: number, raceNo: number, startTime: string, gradeLabel: string|null,
 *   gradeColor: string|null, isFinal: boolean, boat1: {name: string, rank: string|null}|null, cautionHigh: boolean}[]}
 */
export function selectUpcomingDeadlineRaces(
  venuesData,
  nowHHMM,
  { max = UPCOMING_MAX_ROWS, today = null, ...parts },
) {
  for (const k of ["isRaceCancelled", "gradeConfigOf", "splitRacerName"]) {
    if (typeof parts[k] !== "function") {
      throw new TypeError(`selectUpcomingDeadlineRaces: 部品 ${k} が無い（src/utils/raceListDisplay.js の版から呼ぶ）`);
    }
  }
  if (!isHHMM(nowHHMM)) return [];
  const rows = (venuesData || []).flatMap((venue) => {
    const venueCode = Number(venue.placeCd ?? venue.place_cd);
    return (venue.races || [])
      .filter((race) => isUpcoming(race, nowHHMM, parts.isRaceCancelled, today))
      .map((race) => toRow(race, venueCode, parts))
      .filter((row) => row.raceId);
  });
  rows.sort(
    (a, b) =>
      a.startTime.localeCompare(b.startTime) ||
      a.venueCode - b.venueCode ||
      a.raceNo - b.raceNo,
  );
  return rows.slice(0, max);
}

/**
 * 会場の「次のレース」（レース番号順の races から、JST の nowHHMM より後の最初の1本）。
 * トップの会場カードとボット向け HTML（src/utils/raceListDisplay.js の findNextRace 経由）と、生の HTML の本文（rawBodyTop.js）の1本
 * - 時刻が欠けたレース（取り込みの遅れ等）は「まだ判定できない」ので候補に含める（除くと残っているのに「終了」と出る）
 * - 中止が確定したレースは「次のレース」にしない。全中止の会場を「次 4R」と出し、
 *   お気に入りの会場の「本日は中止・順延」と食い違っていた（ファン評価 2026-12-04）
 *
 * @param {(race: object) => boolean} isCancelled 中止の判定（呼び手の行の形に合わせる）
 */
export function findNextRaceBy(races, nowHHMM, isCancelled) {
  return races.find((r) => !isCancelled(r) && (!r.startTime || r.startTime > nowHHMM)) || null;
}

const isHHMM = (v) => typeof v === "string" && HHMM.test(v);

// 締切予定が nowHHMM より後で、中止でない（startTime の欠けた行は入れない）
// today（JST の YYYY-MM-DD）を渡すと、応答の date が今日より前（前日の応答の残り）の行は入れない。
// 今日より後の date は入れる（実の応答には無く、時計を固定した E2E の録画が日付の違う応答を返すため）。
// 日付をまたいで開いたままの画面に前日の応答が残ると、時刻だけの比較では前日のレースを「まもなく」と出す
const isUpcoming = (race, nowHHMM, isRaceCancelled, today) =>
  isHHMM(race.startTime) &&
  race.startTime > nowHHMM &&
  !isRaceCancelled(race) &&
  !(today && typeof race.date === "string" && race.date < today);

function toRow(race, venueCode, { gradeConfigOf, splitRacerName }) {
  const grade = gradeConfigOf(race.raceGrade);
  return {
    raceId: getRaceId({
      rawData: { ...race, placeCd: race.placeCd ?? venueCode },
    }),
    venueCode,
    raceNo: race.raceNo,
    startTime: race.startTime,
    gradeLabel: grade?.label ?? null,
    gradeColor: grade?.color ?? null,
    isFinal: isFinalStage(race.raceStage),
    boat1: boat1Of(race, splitRacerName),
    cautionHigh: race.inCaution?.level === "high",
  };
}

/**
 * スマホで隠れる行（visible 行目より後）と、「もっと見る」に名前を出す会場（隠れた行の先頭から重ねずに最大 names 会場）
 *
 * @returns {{hidden: object[], venues: {venueCode: number, isFinal: boolean}[], hasOthers: boolean}}
 *   isFinal はその会場の隠れた行に優勝戦があるか。hasOthers は名前を出さない会場が隠れた行に残るか
 */
export function moreButtonVenues(
  rows,
  { visible = UPCOMING_MOBILE_VISIBLE, names = UPCOMING_MORE_VENUE_NAMES } = {},
) {
  const hidden = rows.slice(visible);
  const byVenue = new Map();
  for (const row of hidden) {
    const seen = byVenue.get(row.venueCode);
    byVenue.set(row.venueCode, {
      venueCode: row.venueCode,
      isFinal: Boolean(seen?.isFinal || row.isFinal),
    });
  }
  const all = [...byVenue.values()];
  return {
    hidden,
    venues: all.slice(0, names),
    hasOthers: all.length > names,
  };
}
