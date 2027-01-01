/**
 * 龍神ヒント（BOA-1814）の入力。画面が持つこのレースの値を raceHintPick.js の input の形にする。
 * 取れない値は null にする（その候補だけが落ちる）
 */
import { flyingRuns } from "./raceHintPick.js";

/** モーターの入れ替えから数えて、機の値を使わない日数（静的な集計と同じ） */
const SWAP_DAYS = 90;

const day = (d) => Date.parse(d) / 864e5;
const surname = (name) =>
  String(name ?? "")
    .trim()
    .split(/[\s\u3000]+/)[0];

// データ出走表の行（直近3期の合算）の期の文字 "2025/11/01〜2026/04/30" から、合算の始めと終わり
function courseOf(row) {
  if (!row?.entries || !row.periods?.length) return null;
  const ends = row.periods
    .flatMap((p) => p.range.split("〜"))
    .map((d) => d.replaceAll("/", "-"))
    .sort();
  return { n: row.entries, x: row.wins, from: ends[0], to: ends.at(-1) };
}

/**
 * players = prediction.allPlayers、entries = 出走表の f_count の行、courseRows = useSixBoatCourseStats の rows、
 * front = getRaceFrontTakingByRacer の戻り、records = useRacerRunRecords の戻り（F持ちの選手だけでよい）、
 * motorStart = 今のモーターの使用開始日。motorStart が分からない時はモーターの値を使わない
 */
export function buildRaceHintInput({
  raceId,
  venueName,
  players,
  entries,
  courseRows,
  front,
  records,
  windSpeed,
  motorStart,
  meta,
  partial = false,
}) {
  const byBoat = [1, 2, 3, 4, 5, 6].map((no) =>
    (players ?? []).find((p) => Number(p.number) === no),
  );
  if (byBoat.some((p) => !p?.grade)) return null;
  const boats = byBoat.map((p, i) => {
    // F数・前付けは、取れていない時（行や値が無い）を「F なし・前付けでない」にしない
    const fCount = (entries ?? []).find(
      (e) => e.boat_number === i + 1,
    )?.f_count;
    const flying = fCount == null ? null : fCount > 0;
    const taking = front?.[p.racerId];
    const runs = flying ? records?.[p.racerId] : null;
    return {
      id: p.racerId,
      name: surname(p.name),
      grade: p.grade,
      flying,
      motor2Rate: p.motor2Rate ? Number(p.motor2Rate) : null,
      frontTaker: taking ? Boolean(taking.isInya) : null,
      course: courseOf(courseRows?.find((r) => r.boat === i + 1)),
      fRuns: runs ? flyingRuns(runs, i + 1, meta) : null,
    };
  });
  const age = motorStart ? day(raceId.slice(0, 10)) - day(motorStart) : 0;
  return {
    venue: raceId.slice(11, 13),
    venueName,
    windSpeed: windSpeed ?? null,
    motorFresh: age < SWAP_DAYS,
    partial,
    boats,
  };
}
