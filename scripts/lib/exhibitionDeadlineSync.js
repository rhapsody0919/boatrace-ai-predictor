// 展示の取得（直前情報ページ）で見えた締切予定時刻を、races.start_time の日中の追従（N15）に回す。
// 公式の締切は遅延で発走の直前まで動く（江戸川 2026-12-17 9R: 14:38→14:35 を、出走表の取得（発走60分前の1本）では
// 発走の2分後にしか拾えなかった）。直前情報ページには出走表と同じ締切予定時刻の表があり、展示は発走20〜8分前に
// 取るので、追加のリクエスト無しで、追従の最後を発走8分前まで寄せられる。

import { planDeadlineUpdates } from "./preRaceRows.js";
import { updateRacesEach } from "./raceInfoWrite.js";

/** 追従する取得か（live の発走前の窓だけ。補完は発走の後、体重だけの窓は出走表の取得と同じ時刻でスケジュールを読まない） */
export const shouldSyncDeadlines = ({ live, catchup, weightOnly }) =>
  Boolean(live) && !catchup && !weightOnly;

/**
 * 取得結果から、races.start_time を直すべきレースを決める（純関数）。
 * 同じ会場の取得が複数あるときは、会場ごとに最後の取得の表を使い、同じ race_id の更新は1つにまとめる。
 *
 * @param {Array<{race: {venue_code: number}, detail: {status: string, deadlines?: Array<{race_number: number, time: string|null}>}}>} fetched
 * @param {Array<{race_id: string, venue_code: number, race_no: number, start_time: Date}>} schedule getRaceSchedule() の返り値
 * @returns {Array<{race_id: string, start_time: string, previous: string}>}
 */
export function planDeadlineUpdatesFromFetched(fetched, schedule) {
  const deadlinesByVenue = new Map();
  for (const { race, detail } of fetched) {
    if (detail?.status === "ok" && detail.deadlines?.length > 0) {
      deadlinesByVenue.set(race.venue_code, detail.deadlines);
    }
  }
  const updates = new Map();
  for (const [venueCode, deadlines] of deadlinesByVenue) {
    for (const update of planDeadlineUpdates(schedule, venueCode, deadlines).updates) {
      updates.set(update.race_id, update);
    }
  }
  return [...updates.values()];
}

/**
 * 追従を書く。失敗しても展示データの保存は続ける（投げず、理由をログに出す）。ログの形は出走表側
 * （raceInfoWrite.js の logDeadlineUpdates）と同じ「🕒 races.start_time:」
 */
export async function syncDeadlinesFromFetched(fetched, schedule, client, enabled = true) {
  if (!enabled) return { updated: 0 };
  try {
    const updates = planDeadlineUpdatesFromFetched(fetched, schedule);
    if (updates.length === 0) return { updated: 0 };
    let updated = 0;
    const errors = [];
    await updateRacesEach(
      client,
      updates.map((u) => ({ race_id: u.race_id, patch: { start_time: u.start_time } })),
      {
        onOk: () => {
          updated++;
        },
        onError: (raceId, error) => errors.push(`${raceId}: ${error.message}`),
      },
    );
    console.log(
      `  🕒 races.start_time: ${updates.map((u) => `${u.race_id} ${u.previous}→${u.start_time.slice(0, 5)}`).join(", ")}（展示の取得から。更新${updated}件）`,
    );
    for (const message of errors) {
      console.error(`  ❌ races.start_time の更新エラー（展示データの保存は続ける）: ${message}`);
    }
    return { updated };
  } catch (error) {
    console.error(`❌ 締切の追従エラー（展示データの保存は続ける）: ${error.message}`);
    return { updated: 0 };
  }
}
