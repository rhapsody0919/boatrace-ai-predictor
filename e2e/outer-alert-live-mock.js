/**
 * 展示後の予想の spec と layout の spec が使う、取得の差し替え（本番の値ではなく試験の値）。
 */
// DATE は画面の開始日（OUTER_ALERT_LIVE_FROM）より後、BEFORE は前。旗の値に依らず、BEFORE のレースは展示後の値を読まない（名前が「旗が切」の試験は BEFORE で見る）
export const DATE = "2027-01-10";
export const BEFORE = "2026-12-30";
const raceIdOf = (date) => `${date}-09-05`;
export const RACE_ID = raceIdOf(DATE);
export const BEFORE_ID = raceIdOf(BEFORE);
/** 前の日の、今節の前の走 */
const prevIdOf = (date) => `${new Date(Date.parse(date) - 86400000).toISOString().slice(0, 10)}-09-02`;
const BOATS = [1, 2, 3, 4, 5, 6];
const entries = BOATS.map((i) => ({ number: i, name: `選手${i} 太郎`, grade: "B1", racerId: 4000 + i, motorNumber: 10 + i }));
const raceOf = (raceId, names, startTime, weather) => ({
  weather,
  raceId, venueCode: 9, venue: "津", raceNumber: Number(raceId.slice(-2)), startTime,
  cancellationStatus: null, entries: entries.map((e, i) => ({ ...e, name: names?.[i] ?? e.name })), predictions: null, exhibitionData: [], result: null,
});

const ORDER = BOATS.flatMap((i) => BOATS.flatMap((j) => (j === i ? [] : BOATS.filter((k) => k !== i && k !== j).map((k) => [i, j, k]))));
const values = (raceId, w, top3) => ({
  race_id: raceId, racer_ids: BOATS.map((b) => 4000 + b), p_win: w, p_top2: BOATS.map(() => 0.33), p_top3: top3,
  p_trifecta: ORDER.map(([i]) => w[i - 1] / 20),
});
const morningOf = (raceId, morningAlert) => ({
  ...values(raceId, [0.6, 0.1, 0.08, 0.05, 0.02, 0.15], [0.9, 0.5, 0.4, 0.3, 0.3, 0.6]),
  p_top3_rookie: BOATS.map(() => null), alert5_band: null, alert6_band: morningAlert ? 1 : null, model_version: "outer_alert_v2",
});
// 展示後は 5号艇が線を超え、6号艇は線の下（live="both" は6号艇も超える）
const liveOf = (raceId, live, version) => ({
  live_model_version: version,
  ...values(raceId, [0.45, 0.08, 0.18, 0.04, 0.02, 0.23], [0.8, 0.4, 0.5, 0.3, 0.7, live === "both" ? 0.8 : 0.5]),
  wx_src: "prev_result",
  x_late: {
    cols: ["ex", "ex_rank", "ex_minus_min", "ex_minus_mean", "ex_minus_b1", "ws_cp", "wh_cp", "wsec_cp"],
    rows: BOATS.map(() => [6.8, 1, 0, 0, 0, 4, 3, 2]),
  },
});

const TIMES = [6.87, 6.87, 6.64, 6.84, 6.78, 6.72];
const exhibitionRows = (raceId, absentBoat) =>
  BOATS.map((b, i) => ({
    race_id: raceId, boat_number: b, exhibition_time: b === absentBoat ? null : TIMES[i], start_timing: 0.1,
    start_flag: b === 3 ? "F" : null, tilt: 0, is_absent: b === absentBoat, exhibition_course: b === absentBoat ? null : b,
  }));
// 展示の前: 体重だけの行がある
const preRaceRows = (raceId) => BOATS.map((b) => ({ race_id: raceId, boat_number: b, exhibition_time: null, start_timing: null, today_weight: 52, is_absent: false, exhibition_course: null }));
const ORIGINAL = BOATS.flatMap((b, i) => [
  { boat_number: b, kind: "まわり足", value: [5.3, 5.1, 5.6, 5.2, 5.4, 5.5][i] },
  { boat_number: b, kind: "半周ラップ", value: 11 + b / 10 },
]);

/**
 * @param {object} [opts] exhibition は true（展示の後）・false（行が無い）・"preRace"（体重だけの行）。
 *   startTime を NOW（JST 12:00）より前にすると締切の後。morningAlert=false は朝のアラートなし
 */
export async function serve(page, { date = DATE, raceId = raceIdOf(date), live = true, fail = false, exhibition = true, absentBoat = null, names = null, startTime = "23:50", morningAlert = true, results = [], weather = null, liveVersion = "live1" } = {}) {
  const asked = [];
  const NOW = new Date(`${date}T03:00:00Z`); // JST 12:00
  const PREV_ID = prevIdOf(date);
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "rejected");
  });
  const edge = { generatedAt: NOW.toISOString(), updatedAt: NOW.toISOString(), races: [raceOf(raceId, names, startTime, weather)] };
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edge }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  const reply = (route, row) => {
    const single = (route.request().headers()["accept"] ?? "").includes("vnd.pgrst.object");
    if (!single) return route.fulfill({ json: row ? [row] : [] });
    return row ? route.fulfill({ json: row }) : route.fulfill({ status: 406, json: { code: "PGRST116" } });
  };
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => reply(route, morningOf(raceId, morningAlert)));
  await page.route("**/rest/v1/outer_alert_live*", (route) => {
    asked.push(route.request().url());
    return fail ? route.fulfill({ status: 401, json: { code: "42501", message: "permission denied" } }) : reply(route, live ? liveOf(raceId, live, liveVersion) : null);
  });
  await page.route("**/rest/v1/exhibition_data*", (route) => {
    const url = decodeURIComponent(route.request().url());
    if (url.includes(PREV_ID)) return route.fulfill({ json: exhibitionRows(PREV_ID, null) });
    if (exhibition === "preRace") return route.fulfill({ json: preRaceRows(raceId) });
    return route.fulfill({ json: exhibition ? exhibitionRows(raceId, absentBoat) : [] });
  });
  await page.route("**/rest/v1/race_original_exhibition?*", (route) =>
    reply(route, exhibition === true ? { item_labels: "半周ラップ|まわり足", updated_at: NOW.toISOString() } : null),
  );
  await page.route("**/rest/v1/race_original_exhibition_values*", (route) => route.fulfill({ json: exhibition === true ? ORIGINAL : [] }));
  await page.route("**/rest/v1/race_entries*", (route) => {
    // 今節の前の走は6人分を1本で読む
    if (route.request().url().includes("racer_id=in."))
      return route.fulfill({ json: BOATS.map((b) => ({ race_id: PREV_ID, boat_number: b, racer_id: 4000 + b, motor_number: 10 + b })) });
    return route.fulfill({ json: BOATS.map((b) => ({ race_id: raceId, boat_number: b, player_name: `選手${b} 太郎`, grade: "B1" })) });
  });
  await page.route("**/rest/v1/races?*", (route) =>
    route.fulfill({ json: [{ race_id: raceId, venue_code: 9, race_number: 5, start_time: `${startTime}:00`, cancellation_status: null }] }),
  );
  await page.route("**/rest/v1/race_results*", (route) => route.fulfill({ json: results }));
  return asked;
}
