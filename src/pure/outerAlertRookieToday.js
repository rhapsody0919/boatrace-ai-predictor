/**
 * トップと /today の「今日走る新人」の組み立て（spec FR-2、承認モック4版の2）。材料は rookie_daily の今日の行（前日までの記録）、
 * そのレースの races・race_entries、outer_alert_daily.rookie_monthly_avg（新人全体の月ごとの3着内）。
 * 並びは次の締切の近い順で、%の大きい順にはしない（spec）。今日の分を走り終えた新人は、締切を過ぎたレースとして listRookiesClosed が着つきで返す（締切前の行の下に出す）。
 */

const MONTHS_SHOWN = 6;

/** "YYYY-MM" から n か月前までの6つの月（古い順） */
export function lastMonths(raceDate, count = MONTHS_SHOWN) {
  let y = Number(raceDate.slice(0, 4));
  let m = Number(raceDate.slice(5, 7));
  if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) {
    throw new RangeError(`日が YYYY-MM-DD でない: ${raceDate}`);
  }
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.unshift(`${y}-${String(m).padStart(2, "0")}`);
    [y, m] = m === 1 ? [y - 1, 12] : [y, m - 1];
  }
  return out;
}

/** 記録上の最初の走の日から今日までを「1年2か月」「7か月」「12日」で（暦の月で数え、日が足りなければ1か月引く） */
export function debutSpan(firstRunDate, today) {
  const [fy, fm, fd] = firstRunDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  let months = (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
  if (months < 0) throw new RangeError(`最初の走の日 ${firstRunDate} が今日 ${today} より後`);
  if (months === 0) {
    const days = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
    return `${days}日`;
  }
  const y = Math.floor(months / 12);
  months %= 12;
  if (y === 0) return `${months}か月`;
  return months === 0 ? `${y}年` : `${y}年${months}か月`;
}

/** 月ごとの3着内の割合（走の無い月は null）。avg は新人全体の同じ月 */
export function monthlySeries(monthlyTop3, monthlyAvg, raceDate) {
  const own = new Map(monthlyTop3.map((x) => [x.m, x]));
  const avg = new Map((monthlyAvg ?? []).map((x) => [x.m, x]));
  const rate = (x) => (x && x.n > 0 ? x.top3 / x.n : null);
  return lastMonths(raceDate).map((m) => ({
    m,
    n: own.get(m)?.n ?? 0,
    top3: own.get(m)?.top3 ?? 0,
    rate: rate(own.get(m)),
    avg: rate(avg.get(m)),
  }));
}

/**
 * @param {object[]} rows rookie_daily の今日の行
 * @param {Map<string, {venue_code:number, race_number:number, start_time:string|null, cancelled:boolean}>} races
 * @param {Map<string, Map<number, {boat:number, name:string, grade:string}>>} entriesByRacer racer_id→race_id→艇
 * @param {string|null} nowHHMM JST の "HH:MM"
 */
export function listRookiesToday(rows, races, entriesByRacer, nowHHMM, monthlyAvg, today) {
  const items = [];
  for (const r of rows) {
    const next = racesOf(r, races, entriesByRacer)
      .filter(({ race }) => nowHHMM === null || race.start_time.slice(0, 5) > nowHHMM)
      .sort((a, b) => a.race.start_time.localeCompare(b.race.start_time))[0];
    if (next) items.push(itemOf(r, next, monthlyAvg, today));
  }
  return items.sort((a, b) => a.start_time.localeCompare(b.start_time) || a.race_id.localeCompare(b.race_id));
}

/**
 * 見出しの内訳。締切前（open）に入らない人を1人1区分で数え、open と足すと rows の人数になる。
 * closed は締切を過ぎたレースがある人、cancelled は今日の全レースが中止と分かる人、other はレース・艇・締切が読めず分けられない人（中止に数えない）。
 */
export function countRookiesNotOpen(rows, races, open, closed) {
  const openIds = new Set(open.map((it) => it.racer_id));
  const closedIds = new Set(closed.map((it) => it.racer_id));
  const count = { closed: 0, cancelled: 0, other: 0 };
  for (const r of rows) {
    if (openIds.has(r.racer_id)) continue;
    if (closedIds.has(r.racer_id)) count.closed += 1;
    else if (r.race_ids.length > 0 && r.race_ids.every((id) => races.get(id)?.cancelled === true)) count.cancelled += 1;
    else count.other += 1;
  }
  return count;
}

/** 新人の今日のレースのうち、中止でなく締切・艇のあるもの */
function racesOf(r, races, entriesByRacer) {
  return r.race_ids
    .map((id) => ({ id, race: races.get(id), entry: entriesByRacer.get(r.racer_id)?.get(id) }))
    .filter(({ race, entry }) => race && entry && !race.cancelled && race.start_time);
}

function itemOf(r, { id, race, entry }, monthlyAvg, today) {
  return {
    racer_id: r.racer_id,
    race_id: id,
    start_time: race.start_time.slice(0, 5),
    venue_code: race.venue_code,
    race_number: race.race_number,
    ...entry,
    span: debutSpan(r.first_run_date, today),
    runs: r.runs_before,
    series: monthlySeries(r.monthly_top3, monthlyAvg, today),
  };
}

/** 着の札。結果の行が無いレースは「未確定」、結果はあるがその艇の着が無い（失格・欠場等）は「着なし」 */
export function rookieResultLabel(raceId, boat, finishByRace) {
  const f = finishByRace.get(raceId);
  if (!f) return "未確定";
  return f.has(boat) ? `${f.get(boat)}着` : "着なし";
}

/**
 * 締切を過ぎた新人のレース（走り終えた分も含め、1走1行）。新しい締切を上に、着の札つき。
 * 今日でない（nowHHMM が null）ときは締切の後が無いので空。
 * @param {Map<string, Map<number, number>>} finishByRace race_id→艇番→着
 */
export function listRookiesClosed(rows, races, entriesByRacer, nowHHMM, monthlyAvg, today, finishByRace) {
  if (nowHHMM === null) return [];
  const items = [];
  for (const r of rows) {
    for (const x of racesOf(r, races, entriesByRacer)) {
      if (x.race.start_time.slice(0, 5) > nowHHMM) continue;
      items.push({ ...itemOf(r, x, monthlyAvg, today), result: rookieResultLabel(x.id, x.entry.boat, finishByRace) });
    }
  }
  return items.sort((a, b) => b.start_time.localeCompare(a.start_time) || a.race_id.localeCompare(b.race_id));
}
