/**
 * 毎朝の X 投稿の画像の view（morningImageA.js・morningImageB.js の *Html が受ける形）を、材料（morningMaterial.js の MorningMaterial）から作る純関数。
 * 設計 #5320（docs/design/morning-post-rebuild/plan.md §6）。DB・時計・i18n に触れない。
 * 会場名・段階の呼び名は pure の根から読めない定義（scripts/lib/venueNames.js・src/locales/ja/common.json の inCaution.level）にあるので、呼ぶ側が引数で渡す
 * （本文 morningPost.js の venueName と同じ流儀）。
 */
import { splitJstDate } from "../../../src/pure/jstDate.js";
import { highCount, isAfter, monthsSince } from "./morningMaterial.js";
import { bigFinal } from "./morningPostType.js";

/** @typedef {(code: number) => string} VenueName 会場コード → 会場名（scripts/lib/venueNames.js の VENUE_NAMES を引く関数） */

const hm = (start) => start.slice(0, 5);

/** "YYYY-MM-DD" → "12/21" と曜日 "月"（日本の暦日。実行環境の時刻帯に依らない） */
function shortDate(date) {
  const { month, day, weekday } = splitJstDate(date);
  return { date: `${month}/${day}`, weekday };
}
/** "YYYY-MM-DD" → "12/21（月）" */
function dateLabelOf(date) {
  const s = shortDate(date);
  return `${s.date}（${s.weekday}）`;
}

/** 行を会場コードの昇順の組にし、各組の中をレース番号の順にする */
function groupByVenue(rows) {
  const by = new Map();
  for (const r of rows) by.set(r.venue, [...(by.get(r.venue) ?? []), r]);
  return [...by.keys()]
    .sort((a, b) => a - b)
    .map((venue) => ({ venue, rows: by.get(venue).sort((a, b) => a.rno - b.rno) }));
}

/**
 * 5・6号艇アラートの艇番。1レースに5号艇と6号艇の両方が出ていても早見表のマスの印は1つなので、小さい方（5）にする。
 * 理由: 材料の並びに頼らず日ごとに揺れない決め方が艇番の大小しか無い。両方あるレースは本文のアラートの行（morningPost.js の alertBlock）に
 * 艇ごとに載るので、画像で片方の印が隠れても情報は失われない
 * @param {number[]} boats
 * @returns {5|6|null}
 */
export function alertBoatOf(boats) {
  const valid = boats.filter((b) => b === 5 || b === 6);
  return valid.length ? Math.min(...valid) : null;
}

/**
 * 型1 早見表の view（会場ごと・レース番号順）
 * @param {import("./morningMaterial.js").MorningMaterial} material
 * @param {{venueName: VenueName}} options
 * @returns {import("./morningImageA.js").SheetView}
 */
export function sheetViewOf(material, { venueName }) {
  return {
    ...shortDate(material.date),
    racesTotal: material.racesLive ?? material.racesTotal,
    highCount: highCount(material.races),
    venues: groupByVenue(material.races).map(({ venue, rows }) => ({
      name: venueName(venue),
      cells: rows.map((r) => ({ rno: r.rno, start: hm(r.start), pct: r.pct, level: r.level, alertBoat: alertBoatOf(r.alertBoats) })),
    })),
  };
}

/** 数えるアラートか（本文 morningPost.js の answerLines と同じ: 返還・結果なしは数えない） */
const alertCounts = (a) => !a.excluded && Number.isInteger(a.rank);
/** 数える崩れやすいレースか（同上） */
const raceCounts = (r) => r.counted && Number.isInteger(r.boat1Rank);

/**
 * 型2 昨日の答え合わせの view。昨日の材料が無ければ RangeError。
 * アラートは数える物だけ（返還・結果なしは除く。本文の件数と同じ）。マスは数えない物を refunded にする（answerHtml が「返」と出して件数から外す）。
 * 結果の出ていない（boat1Rank が null の）物も、本文が数えないので refunded にして数を合わせる
 * @param {import("./morningMaterial.js").MorningMaterial} material
 * @param {{venueName: VenueName}} options
 * @returns {import("./morningImageA.js").AnswerView}
 */
export function answerViewOf(material, { venueName }) {
  const y = material.yesterday;
  if (!y) throw new RangeError("型2 の材料（昨日）が無い");
  return {
    ...shortDate(y.date),
    alerts: y.alerts
      .filter(alertCounts)
      .sort((a, b) => a.venue - b.venue || a.rno - b.rno || a.boat - b.boat)
      .map((a) => ({ name: venueName(a.venue), rno: a.rno, boat: a.boat, player: a.name, grade: a.grade, place: a.rank })),
    venues: groupByVenue(y.caution).map(({ venue, rows }) => ({
      name: venueName(venue),
      cells: rows.map((r) => ({ rno: r.rno, pct: r.pct, place: r.boat1Rank, refunded: !raceCounts(r) })),
    })),
  };
}

/**
 * 型3 今日走る新人の全員の view（デビューが新しい順。同じ月数は次の締切（無ければ最初のレース）が早い順、次に選手番号。morningMaterial.js の rookiesShown と同じ決まり）。
 * 本文と違い人数の上限は無く、送る時刻より前に走り終えた人も載せる（走るレースが1つも無い人だけ除く）
 * @param {import("./morningMaterial.js").MorningMaterial} material
 * @param {{venueName: VenueName, cheer: string}} options
 * @returns {import("./morningImageB.js").RookiesView}
 */
export function rookiesViewOf(material, { venueName, cheer }) {
  const key = (r) => (r.races.find((x) => isAfter(x.start, material.sendAt)) ?? r.races[0]).start;
  const rookies = material.rookies
    .filter((r) => r.races.length > 0)
    .map((r) => ({ r, months: monthsSince(r.firstRunDate, material.date), at: key(r) }))
    .sort((a, b) => a.months - b.months || a.at.localeCompare(b.at) || a.r.racer_id - b.r.racer_id)
    .map(({ r }) => ({
      name: r.name,
      grade: r.grade,
      firstRunDate: r.firstRunDate,
      races: r.races.map((x) => ({ boat: x.boat, venue: venueName(x.venue), raceNo: x.rno, closeAt: hm(x.start) })),
    }));
  return { dateLabel: dateLabelOf(material.date), today: material.date, cheer, rookies };
}

/**
 * 型4 優勝戦の view（morningPostType.js の bigFinal が選ぶ1つ）。優勝戦が無い・そのレースの注意度が material.races に無いときは RangeError。
 * 注意度の%と段は material.races の同じレースの pct・level。段の呼び名は levelLabels（サイトの src/locales/ja/common.json の inCaution.level の high・mid・low）を呼ぶ側が渡す
 * @param {import("./morningMaterial.js").MorningMaterial} material
 * @param {{venueName: VenueName, levelLabels: {high: string, mid: string, low: string}}} options
 * @returns {import("./morningImageB.js").FinalView}
 */
export function finalViewOf(material, { venueName, levelLabels }) {
  const final = bigFinal(material);
  if (!final) throw new RangeError("型4 の材料（優勝戦）が無い");
  const race = material.races.find((r) => r.race_id === final.race_id);
  const label = race ? levelLabels[race.level] : undefined;
  if (!label) throw new RangeError(`優勝戦 ${final.race_id} のイン崩れ注意度が材料に無い`);
  return {
    venue: venueName(final.venue),
    raceNo: final.rno,
    closeAt: hm(final.start),
    title: final.title,
    dateLabel: dateLabelOf(material.date),
    entries: [...final.boats]
      .sort((a, b) => a.boat - b.boat)
      .map((b) => ({ boat: b.boat, name: b.name, grade: b.grade, p: b.pWin, meet: b.meet })),
    caution: { pct: race.pct, label },
  };
}
