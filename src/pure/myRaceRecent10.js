/**
 * /my のレースボード「直近10走」部品（docs/design/my-dashboard/race-board.md §3 `myRace.recent10`）の走の絞り込み。
 * 開いているレースより前の走だけを、古い→新しいの順で最大 count 走返す（そのレースの時点で分からない走を混ぜない）。
 * 走は getRacerScopedRaceStats の行（raceId を持つ）。同じ日の走も race_id で並べ直す（日付だけの並びは読み込みごとに入れ替わる、BOA-588）
 */
export function recentRunsBefore(records, raceId, count = 10) {
  if (!Array.isArray(records) || typeof raceId !== "string") return [];
  return records
    .filter((r) => typeof r?.raceId === "string" && r.raceId < raceId)
    .sort((a, b) => a.raceId.localeCompare(b.raceId))
    .slice(-count);
}
