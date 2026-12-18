import { test, expect } from "./fixtures.js";

/**
 * 会場ページの「今節のモーター」で号機を選ぶと図の線が太く濃くなる（オーナー 2026-12-18）。取得は録画に無いので作り物を返す（本番へ素通しさせない）。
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

// 前節までの節（最終日）。毎日1走なので通算30走は 7/30 に届き、8/9 の節から点が出る
const PAST_ENDS = ["2026-07-12", "2026-07-26", "2026-08-09", "2026-08-23", "2026-09-06", "2026-09-20"];
const handlers = {
  race_series: (url) => (url.includes("end_date=lt.") ? PAST_ENDS.map((end_date) => ({ end_date })) : [{ venue_code: V, start_date: "2026-10-05", end_date: "2026-10-10", total_days: 6, class_code: "G3", kind: "g3", title: "推移杯", grade: "G3" }]),
  venue_motor_stats: () => [],
  venue_motor_start_dates: () => [{ start_date: "2026-07-01" }],
  racer_profiles: () => [],
  motor_pretest_stats: (url) => (url.includes("select=race_date") ? [{ race_date: "2026-10-04" }] : rows.today.map(({ racer_id, motor_number }) => ({ racer_id, motor_number, motor_2rate: 40, pretest_time: 6.8 }))),
  races: (url) => (url.includes("race_date=gte.") ? genRaces : null),
  race_entries: (url) => (url.includes("race_id=in.") ? rows.entries : rows.today),
  race_results: (url) => (url.includes("race_id=in.") ? rows.results : null),
};

async function openVenue(page) {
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
  return trend;
}

test("号機を選ぶ: 表の行・右端の札で選ぶと線が太く濃く、ほかは薄く、上に札が出て、札・同じ行・同じ札でもう一度押すと外れる", async ({ page }) => {
  const trend = await openVenue(page);
  const chip = page.getByTestId("venue-meet-motors-picked");
  const core = (sel) => trend.locator(`${sel} .tl-core`);

  // 選ぶ前: 札は無く、同じ段に案内が出ている。太い線も、薄い線も無い。選んでも外しても図は動かない
  const guide = page.getByTestId("venue-meet-motors-pick-guide");
  await expect(guide).toBeVisible();
  // ページ内の位置（スクロールに左右されない）
  const yOf = () => trend.locator(".tl-swatches").evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  const y0 = await yOf();
  await expect(chip).toHaveCount(0);
  await expect(trend.locator(".tl-s.is-picked")).toHaveCount(0);
  await expect(trend.locator(".tl-s.is-dim")).toHaveCount(0);

  // 表の行を押す（31号機は上位の先頭）: その1本だけ太く濃く、ほかの線は薄く、札は号機名つき
  const row = page.getByTestId("venue-meet-motors-row").filter({ has: page.locator(".vmm-motor", { hasText: /^31$/ }) });
  await row.click();
  await expect(chip).toHaveText(/選んだ号機: 31号機/);
  await expect(guide).toHaveCount(0);
  expect(Math.abs((await yOf()) - y0)).toBeLessThan(1);
  await expect(trend.locator(".tl-s.is-picked")).toHaveCount(1);
  await expect(trend.locator(".tl-s.is-picked.tl-s-hi1")).toHaveCount(1);
  expect(await trend.locator(".tl-s.is-dim").count()).toBeGreaterThan(5);
  await expect(row).toHaveClass(/vmm-row-picked/);
  await expect(core(".tl-s.is-picked")).toHaveCSS("stroke-width", "3.6px");
  await expect(trend.locator(".tl-end.is-picked .tl-end-mark")).toHaveText("31");

  // 右端の別の札を押すと選び直す（図の枠の「押した時点」は動かない）
  await trend.locator(".tl-end", { has: page.locator(".tl-end-mark.tl-s-lo1") }).click();
  await expect(trend.locator(".tl-s.is-picked")).toHaveCount(1);
  await expect(trend.locator(".tl-s.is-picked.tl-s-lo1")).toHaveCount(1);
  await expect(trend.locator(".tl-pick-hint").last()).toBeVisible();
  await expect(row).not.toHaveClass(/vmm-row-picked/);

  // 選んだ機を札の「✕」で外す（外す前後で図の位置が同じ）
  const yChip = await yOf();
  await chip.click();
  await expect(chip).toHaveCount(0);
  await expect(guide).toBeVisible();
  expect(Math.abs((await yOf()) - yChip)).toBeLessThan(1);
  // 外したあとの focus は札の段へ（キーボードで位置を見失わない）
  await expect(trend.locator(".vmm-pick-row")).toBeFocused();
  await expect(trend.locator(".tl-s.is-picked")).toHaveCount(0);
  await expect(trend.locator(".tl-s.is-dim")).toHaveCount(0);

  // 同じ行をもう一度押すと外れる。出番のレースへのリンクは選ばずに開く（遷移はここでは見ない）
  await row.click();
  await expect(chip).toHaveCount(1);
  await row.click();
  await expect(chip).toHaveCount(0);
  // キーボード: 号機のボタンに focus して Enter で選べる
  await row.getByRole("button").focus();
  await page.keyboard.press("Enter");
  await expect(chip).toHaveText(/31号機/);
  await expect(row.getByRole("button")).toHaveAttribute("aria-pressed", "true");
});

test("375px: 表の行を押すと、図の頭が画面の外のときは図の頭まで送り、押したあと図の頭が画面に入る", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const trend = await openVenue(page);
  const head = page.locator("#venue-meet-motors-trend");
  await page.getByTestId("venue-meet-motors").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.getElementById("venue-meet-motors").getBoundingClientRect().top + window.scrollY));
  expect(await head.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(812);
  await page.getByTestId("venue-meet-motors-row").first().click();
  await expect(page.getByTestId("venue-meet-motors-picked")).toBeVisible();
  await expect.poll(() => head.evaluate((el) => el.getBoundingClientRect().top), { timeout: 5000 }).toBeLessThan(200);
  expect(await head.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(-1);
  await expect(trend.locator(".tl-s.is-picked")).toHaveCount(1);
});
