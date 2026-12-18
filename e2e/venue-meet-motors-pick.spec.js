import { test, expect } from "./fixtures.js";

/**
 * 会場ページの「今節のモーター」で号機を選ぶと図の線がその1機に替わる（オーナー 2026-12-18、案E）。取得は録画に無いので作り物を返す（本番へ素通しさせない）。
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

test("号機を選ぶ: 図は選んだ1機の太線と平均と帯だけ。選ぶ前は表の1行目の号機で、表の行を押すと替わり、札の「✕」・同じ行でもう一度押すと表の1行目に戻る", async ({ page }) => {
  const trend = await openVenue(page);
  const chip = page.getByTestId("venue-meet-motors-picked");
  const shownChip = page.getByTestId("venue-meet-motors-shown");
  const rowOf = (n) => page.getByTestId("venue-meet-motors-row").filter({ has: page.locator(".vmm-motor", { hasText: new RegExp(`^${n}$`) }) });

  // 選ぶ前: ✕つきの札は無く、表の1行目の札が出ている。図は表の1行目（31号機）の太線1本だけ
  await expect(shownChip).toHaveText("選んだ号機: 31号機");
  await expect(chip).toHaveCount(0);
  await expect(trend.locator(".tl-s")).toHaveCount(1);
  await expect(trend.locator(".tl-s.is-picked .tl-core")).toHaveCSS("stroke-width", "3.6px");
  expect((await trend.locator(".tl-end-mark").allTextContents()).sort()).toEqual(["31", "平均"].sort());
  // 図の見出しから説明の行までの距離（図の枠が固定で動くことがあるので、ページ内の位置は使わない）。選んでも外しても図は動かない
  const yOf = () => trend.locator(".vmm-caption").evaluate((el) => el.getBoundingClientRect().top - el.closest("[data-testid=venue-meet-motors-trend]").getBoundingClientRect().top);
  const y0 = await yOf();

  // 別の行（40号機）を押す: 線がその1機に替わり、札が出る
  await rowOf(40).click();
  await expect(chip).toHaveText(/選んだ号機: 40号機/);
  await expect(shownChip).toHaveCount(0);
  expect(Math.abs((await yOf()) - y0)).toBeLessThan(1);
  await expect(trend.locator(".tl-s")).toHaveCount(1);
  expect((await trend.locator(".tl-end-mark").allTextContents()).sort()).toEqual(["40", "平均"].sort());
  await expect(rowOf(40)).toHaveClass(/vmm-row-picked/);
  await expect(rowOf(31)).not.toHaveClass(/vmm-row-picked/);
  // 選んだ1機の線は太く（芯 3.6px）、各節の点が付き、全機の帯と平均の点線は選び替えても1つずつ残る
  await expect(trend.locator(".tl-s.is-picked .tl-core")).toHaveCSS("stroke-width", "3.6px");
  expect(await trend.locator(".tl-s.is-picked .tl-dot").count()).toBeGreaterThanOrEqual(2);
  await expect(trend.locator(".vmm-band")).toHaveCount(1);
  await expect(trend.locator(".vmm-avg")).toHaveCount(1);
  // 右端の札の値は %。選んだ号機の札は太字
  for (const v of await trend.locator(".tl-end-value").allTextContents()) expect(v).toMatch(/^\d+\.\d%$/);
  await expect(trend.locator(".vmm-end.is-picked .tl-end-mark")).toHaveText("40");

  // 札の「✕」で外すと表の1行目に戻る（外す前後で図の位置が同じ。focus は札の段へ）
  const yChip = await yOf();
  await chip.click();
  await expect(chip).toHaveCount(0);
  await expect(shownChip).toHaveText("選んだ号機: 31号機");
  expect(Math.abs((await yOf()) - yChip)).toBeLessThan(1);
  await expect(trend.locator(".vmm-pick-row")).toBeFocused();
  expect((await trend.locator(".tl-end-mark").allTextContents()).sort()).toEqual(["31", "平均"].sort());

  // 同じ行をもう一度押すと外れる。キーボード: 号機のボタンに focus して Enter で選べる
  await rowOf(40).click();
  await expect(chip).toHaveCount(1);
  await rowOf(40).click();
  await expect(chip).toHaveCount(0);
  await rowOf(40).getByRole("button").focus();
  await page.keyboard.press("Enter");
  await expect(chip).toHaveText(/40号機/);
  await expect(rowOf(40).getByRole("button")).toHaveAttribute("aria-pressed", "true");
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
  await expect(trend.locator(".tl-s")).toHaveCount(1);
});
