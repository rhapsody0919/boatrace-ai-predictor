import { test, expect } from "./fixtures.js";

/**
 * 会場ページの「今節のモーター」の推移の図（BOA-1744）。取得は録画に無いので作り物を返す（本番へ素通しさせない）。
 * 12機（31〜42号機）が 7〜9月に毎日1走し、着は号機の小さい順（31号機が最も強い）。今節は 10/5 から、今日は 10/6
 */
const DAY = "2026-10-06";
const V = 7;
const id = (d, r) => `${d}-0${V}-${String(r).padStart(2, "0")}`;
const dates = Array.from({ length: 92 }, (_, n) => new Date(Date.UTC(2026, 6, 1) + n * 864e5).toISOString().slice(0, 10));
// 1日2レース。12機を日ごとにずらして2組に分け（どの機も毎日1走、3か月で92走）、着は号機の小さい順（31号機が最も強い）
const lineup = (d, r) => {
  const n = dates.indexOf(d);
  return Array.from({ length: 6 }, (_, k) => 31 + ((n * 5 + (r - 1) * 6 + k) % 12));
};
const genRaces = dates.flatMap((d) => [1, 2].map((r) => ({ race_id: id(d, r), race_date: d })));
const rows = {
  entries: genRaces.flatMap(({ race_id, race_date }) => lineup(race_date, +race_id.slice(-2)).map((motor_number, b) => ({ race_id, boat_number: b + 1, motor_number }))),
  results: genRaces.map(({ race_id, race_date }) => {
    // 強さは号機の小さい順に、日と艇で決まるぶれを足す（線が実物のように上下する）
    const n = dates.indexOf(race_date);
    const score = (m, b) => m + ((n * 7 + b * 5 + m * 3) % 11);
    const order = lineup(race_date, +race_id.slice(-2)).map((m, b) => ({ m, boat: b + 1, s: score(m, b) })).sort((a, z) => a.s - z.s || a.m - z.m);
    const r = { race_id, race_status: null };
    order.forEach(({ boat }, k) => Object.assign(r, { [`rank${k + 1}`]: boat, [`actual_course_${boat}`]: boat }));
    return r;
  }),
  today: Array.from({ length: 12 }, (_, k) => ({
    race_id: id(DAY, k < 6 ? 1 : 2), boat_number: (k % 6) + 1, motor_number: 31 + k, racer_id: 7000 + k,
    player_name: `乗り手${k + 1}`, grade: "A2", motor_2rate: 40,
  })),
};

// 前節までの節（最終日）。毎日1走なので通算30走は 7/30 に届く: 7/12・7/26 の節は点が無く、8/9 の節から点が出る
const PAST_ENDS = ["2026-07-12", "2026-07-26", "2026-08-09", "2026-08-23", "2026-09-06", "2026-09-20"];
const handlers = {
  race_series: (url) => (url.includes("end_date=lt.") ? PAST_ENDS.map((end_date) => ({ end_date })) : [{ venue_code: V, start_date: "2026-10-05", end_date: "2026-10-10", total_days: 6, class_code: "G3", kind: "g3", title: "推移杯", grade: "G3" }]),
  venue_motor_stats: () => [],
  venue_motor_start_dates: () => [{ start_date: process.env.GEN ?? "2026-07-01" }],
  racer_profiles: () => [],
  motor_pretest_stats: (url) => (url.includes("select=race_date") ? [{ race_date: "2026-10-04" }] : rows.today.map(({ racer_id, motor_number }) => ({ racer_id, motor_number, motor_2rate: 40, pretest_time: 6.8 }))),
  races: (url) => (url.includes("race_date=gte.") ? genRaces.filter((r) => r.race_date >= decodeURIComponent(url.match(/race_date=gte\.([0-9-]+)/)[1])) : null),
  race_entries: (url) => (url.includes("race_id=in.") ? rows.entries.filter((e) => decodeURIComponent(url).includes(e.race_id)) : rows.today),
  race_results: (url) => (url.includes("race_id=in.") ? rows.results.filter((e) => decodeURIComponent(url).includes(e.race_id)) : null),
};


const SHOTS = "tmp-shots";
const OUT = process.env.OUT ?? "real";
for (const [w, h] of [[375, 812], [1440, 900]]) for (const scheme of (process.env.SCHEMES ?? "light,dark").split(",")) {
  test(`shot ${OUT} ${w} ${scheme}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ colorScheme: scheme });
    await page.route("**/api/predictions/**", (route) =>
      route.fulfill({ json: { generatedAt: `${DAY}T00:00:00Z`, updatedAt: `${DAY}T00:00:00Z`, races: Array.from({ length: 12 }, (_, i) => ({ raceId: id(DAY, i + 1), venueCode: V, raceNumber: i + 1, startTime: `${10 + i}:30`, raceGrade: "G3", raceTitle: "推移杯", entries: [], predictions: {}, exhibitionData: [], result: null })) } }),
    );
    await page.route(/\/rest\/v1\/([a-z_]+)\?/, (route) => {
      const url = route.request().url();
      const table = url.match(/\/rest\/v1\/([a-z_]+)\?/)[1];
      const body = handlers[table]?.(url);
      if (body == null) return route.fallback();
      const q = new URL(url).searchParams;
      const from = Number(q.get("offset") ?? 0);
      return route.fulfill({ json: body.slice(from, from + Number(q.get("limit") ?? body.length)) });
    });
    await page.clock.setFixedTime(new Date(`${DAY}T09:00:00+09:00`));
    await page.goto(`/venue/${V}`, { waitUntil: "domcontentloaded" });
    const trend = page.getByTestId("venue-meet-motors-trend");
    await page.getByTestId("venue-meet-motors").scrollIntoViewIfNeeded();
    await expect(trend).toBeVisible({ timeout: 30000 });
    if (!process.env.NOPICK) {
      await page.locator("tr.vmm-row-picked, .vmm-motor-btn").first().click();
      await page.waitForTimeout(600);
    }
    await page.evaluate(() => {
      for (const el of document.querySelectorAll("body *")) {
        const pos = getComputedStyle(el).position;
        if ((pos === "fixed" || pos === "sticky") && !el.closest("[data-testid=venue-meet-motors-trend]") && !el.contains(document.querySelector("[data-testid=venue-meet-motors-trend]"))) el.style.visibility = "hidden";
      }
    });
    await page.waitForTimeout(300);
    const box = await trend.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height }; });
    await page.screenshot({ path: `${SHOTS}/${OUT}-${w}-${scheme}.png`, fullPage: true, clip: box });
  });
}
