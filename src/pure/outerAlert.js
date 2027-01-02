/**
 * 5号艇・6号艇アラート（外枠が絡みやすいレース）の画面の組み立て。spec FR-1、plan §5。
 * 材料は朝の生成が書いた outer_alert_predictions の行（締切の後は書き換えない）と、レースの情報・着・前日の要約（outer_alert_daily）。
 *
 * - アラートは alert5_band・alert6_band が値を持つ艇。帯の実績は outerAlertBands.js（manifest の写し）で引く
 * - 中止のレースと、欠場の艇がいるレースは一覧と結果から外す（plan §5「返還・欠場のレースは数えない」）
 * - 今日の確定分: 着が無いレース（未確定）は分母に入れない。完走しなかった艇（rank が null）は3着内でない側に入れる
 * - 昨日の結果: 朝のジョブが outer_alert_daily.alerts に書いた着と除外の印をそのまま使う（anon は race_facts を読めない）
 * - 直近の集計は件数と割合を並べ、窓（30日）がそろうまでは full を false にして画面が日数を添える。1日分（昨日の結果）は率を出さない
 */
import { parseRaceId } from "./raceId.js";
import {
  OUTER_ALERT_BAND_PAST,
  OUTER_ALERT_WINDOW_DAYS,
} from "./outerAlertBands.js";

const OUTER_BOATS = [5, 6];

const hhmmOf = (start) => String(start ?? "").slice(0, 5);

/** 1行の予測から、アラートの艇ごとの項目を出す（無ければ空の配列） */
function alertsOfRow(row) {
  const out = [];
  for (const boat of OUTER_BOATS) {
    const band = row[`alert${boat}_band`];
    if (band === null || band === undefined) continue;
    const past = OUTER_ALERT_BAND_PAST[boat][band];
    if (!past) throw new RangeError(`outer alert: ${row.race_id} の ${boat}号艇の帯 ${band} が範囲の外`);
    out.push({
      race_id: row.race_id,
      boat,
      band,
      racer_id: row.racer_ids?.[boat - 1] ?? null,
      past,
    });
  }
  return out;
}

/**
 * 欠場で一覧から外したアラート（中止のレースは数えない）。画面が場・R・艇で断る。
 * own は欠場の艇そのもの（直前情報）、race は結果の「欠」でレースごと外した分（ほかの艇の欠場）
 */
export function droppedAlerts({ predictions, races, absentRaceIds = new Set(), absentBoats = new Set() }) {
  const own = [];
  const race = [];
  for (const a of predictions.filter((row) => races.get(row.race_id)?.cancelled === false).flatMap(alertsOfRow)) {
    const to = absentBoats.has(`${a.race_id}:${a.boat}`) ? own : absentRaceIds.has(a.race_id) ? race : null;
    if (!to) continue;
    const { venue_code, race_number } = races.get(a.race_id);
    to.push({ venue_code, race_number, boat: a.boat });
  }
  return { own, race, total: own.length + race.length };
}

/** 中止のレースに付いていたアラートの数。全部が中止の日に「基準を超えた艇がいません」と言わないために数える */
export function cancelledAlertCount({ predictions, races }) {
  return predictions.filter((row) => races.get(row.race_id)?.cancelled === true).flatMap(alertsOfRow).length;
}

/**
 * 一覧に出すアラートの項目（締切の早い順）。中止・欠場のレースと、直前情報で欠場と分かった艇は外す。
 * @param {{predictions: object[], races: Map<string, {venue_code:number, race_number:number, start_time:string|null, cancelled:boolean}>,
 *   absentRaceIds: Set<string>}} params
 */
export function listAlerts({ predictions, races, absentRaceIds, absentBoats = new Set() }) {
  const items = [];
  for (const row of predictions) {
    const race = races.get(row.race_id);
    if (!race || race.cancelled || absentRaceIds.has(row.race_id)) continue;
    for (const a of alertsOfRow(row)) {
      if (absentBoats.has(`${a.race_id}:${a.boat}`)) continue;
      items.push({
        ...a,
        venue_code: race.venue_code,
        race_number: race.race_number,
        start_time: hhmmOf(race.start_time) || null,
      });
    }
  }
  return items.sort(
    (x, y) =>
      String(x.start_time ?? "99:99").localeCompare(String(y.start_time ?? "99:99")) ||
      x.race_id.localeCompare(y.race_id) ||
      x.boat - y.boat,
  );
}

/** 締切の前と後に分け、締切の前の艇ごとの件数を出す。nowHHMM は JST の "HH:MM"（今日でなければ null で全部を締切の後にする） */
export function splitByDeadline(items, nowHHMM) {
  const isClosed = (it) => nowHHMM === null || (it.start_time !== null && it.start_time <= nowHHMM);
  const open = items.filter((it) => !isClosed(it));
  const closed = items.filter(isClosed);
  const openByBoat = { 5: 0, 6: 0 };
  for (const it of open) openByBoat[it.boat] += 1;
  return { open, closed, openByBoat };
}

/**
 * 着を付けた結果と「n件中m件」。着が無いレースは pending に数え、分母に入れない。
 * @param {object[]} items listAlerts の項目
 * @param {Map<string, Map<number, number|null>>} finishByRace レースごとの 艇番→着（完走しなかった艇は null）
 */
export function judgeAlerts(items, finishByRace) {
  const rows = [];
  let pending = 0;
  for (const it of items) {
    const finish = finishByRace.get(it.race_id);
    if (!finish) {
      pending += 1;
      continue;
    }
    const rank = finish.has(it.boat) ? finish.get(it.boat) : null;
    rows.push({ ...it, rank, top3: rank !== null && rank <= 3 });
  }
  return { rows, n: rows.length, hit: rows.filter((r) => r.top3).length, pending };
}

/**
 * 前日の要約の alerts（[{race_id, boat, band, pos, excluded}]）から、昨日の結果と「n件中m件」。
 * excluded の行（返還・欠場・中止・1〜3着がそろわないレース）は一覧にも分母にも入れない。pos は 1〜6 か null（着の無い艇）で、
 * null は3着内でない側に入れる。ほかの値は RangeError。並びは race_id・艇番の順
 * @param {{alerts: Array<{race_id:string, boat:number, band:number, pos:number|null, excluded:boolean}>}|null} dailyRow
 */
export function resultsFromDaily(dailyRow) {
  if (!dailyRow) return null;
  if (!Array.isArray(dailyRow.alerts)) throw new RangeError(`outer alert daily: ${dailyRow.race_date} の alerts が配列でない`);
  const rows = dailyRow.alerts
    .filter((a) => !a.excluded)
    .map((a) => {
      const race = parseRaceId(a.race_id);
      const posOk = a.pos === null || (Number.isInteger(a.pos) && a.pos >= 1 && a.pos <= 6);
      if (!race || !posOk || !OUTER_ALERT_BAND_PAST[a.boat]?.[a.band]) throw new RangeError(`outer alert daily: 不正な行 ${JSON.stringify(a)}`);
      const rank = a.pos;
      return { race_id: a.race_id, boat: a.boat, band: a.band, venue_code: race.venueCode, race_number: race.raceNo, rank, top3: rank !== null && rank <= 3 };
    })
    .sort((x, y) => x.race_id.localeCompare(y.race_id) || x.boat - y.boat);
  return { date: dailyRow.race_date, rows, n: rows.length, hit: rows.filter((r) => r.top3).length };
}

/**
 * 直近の前日の要約（outer_alert_daily の行、新しい順でも古い順でもよい）から艇ごとの合計。
 * rate・baseRate は件数が0なら null。full は窓の日数がそろったか（そろうまで画面は「○日分」を添える）。
 * @param {Array<{race_date:string, boats: Record<string, {all_n:number, all_top3:number, alert_n:number, alert_top3:number}>}>} dailyRows
 * @param {number} [windowDays=30]
 */
export function summarizeRecent(dailyRows, windowDays = OUTER_ALERT_WINDOW_DAYS) {
  const sorted = [...dailyRows].sort((a, b) => b.race_date.localeCompare(a.race_date)).slice(0, windowDays);
  const days = sorted.length;
  const full = days >= windowDays;
  const boats = {};
  for (const boat of OUTER_BOATS) {
    const sum = { all_n: 0, all_top3: 0, alert_n: 0, alert_top3: 0 };
    for (const d of sorted) {
      const b = d.boats?.[String(boat)];
      if (!b) throw new RangeError(`outer alert daily: ${d.race_date} に ${boat}号艇の値が無い`);
      for (const k of Object.keys(sum)) sum[k] += Number(b[k]);
    }
    boats[boat] = {
      n: sum.alert_n,
      hit: sum.alert_top3,
      rate: sum.alert_n > 0 ? sum.alert_top3 / sum.alert_n : null,
      baseRate: sum.all_n > 0 ? sum.all_top3 / sum.all_n : null,
    };
  }
  return {
    days,
    from: days ? sorted[days - 1].race_date : null,
    to: days ? sorted[0].race_date : null,
    full,
    boats,
  };
}

/** 締切の後の行の着（未確定・着の無い艇も出す）。3着内は hit。finish は judgeAlerts と同じ レースごとの 艇番→着 */
export function alertResultLabel(it, finish) {
  const f = finish.get(it.race_id);
  if (!f) return { text: "未確定", hit: false };
  if (!f.has(it.boat)) return { text: "着なし", hit: false };
  const rank = f.get(it.boat);
  return { text: `${rank}着`, hit: rank <= 3 };
}

// 行の割合の呼び名。割合は見込みの区分ごとの値で、号艇の全体の率（下の段の38%等）ではない
export const PAST_LABEL = "過去のアラートの3着以内（見込みが同程度）";

/** 行の割合の字（件数から） */
export const pct = (hit, n) => `${Math.round((hit / n) * 100)}%`;
