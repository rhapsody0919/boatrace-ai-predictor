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
  venue_motor_start_dates: () => [{ start_date: "2026-07-01" }],
  racer_profiles: () => [],
  motor_pretest_stats: (url) => (url.includes("select=race_date") ? [{ race_date: "2026-10-04" }] : rows.today.map(({ racer_id, motor_number }) => ({ racer_id, motor_number, motor_2rate: 40, pretest_time: 6.8 }))),
  races: (url) => (url.includes("race_date=gte.") ? genRaces : null),
  race_entries: (url) => (url.includes("race_id=in.") ? rows.entries : rows.today),
  race_results: (url) => (url.includes("race_id=in.") ? rows.results : null),
};

test("推移の図: 2連率が既定で、上位は茶・下位は灰の線と右端の号機の札、タブで1着率に替わり、押すとその節の終わりまでの値", async ({ page }) => {
  await page.route("**/api/predictions/**", (route) =>
    route.fulfill({ json: { generatedAt: `${DAY}T00:00:00Z`, updatedAt: `${DAY}T00:00:00Z`, races: Array.from({ length: 12 }, (_, i) => ({ raceId: id(DAY, i + 1), venueCode: V, raceNumber: i + 1, startTime: `${10 + i}:30`, raceGrade: "G3", raceTitle: "推移杯", entries: [], predictions: {}, exhibitionData: [], result: null })) } }),
  );
  await page.route(/\/rest\/v1\/([a-z_]+)\?/, (route) => {
    const url = route.request().url();
    const table = url.match(/\/rest\/v1\/([a-z_]+)\?/)[1];
    const body = handlers[table]?.(url);
    if (body == null) return route.fallback();
    // offset・limit（1000行ずつのページ送り）を守る。守らないと全行を毎回返し、取得が終わらない
    const q = new URL(url).searchParams;
    const from = Number(q.get("offset") ?? 0);
    return route.fulfill({ json: body.slice(from, from + Number(q.get("limit") ?? body.length)) });
  });
  await page.clock.setFixedTime(new Date(`${DAY}T09:00:00+09:00`));
  await page.goto(`/venue/${V}`, { waitUntil: "domcontentloaded" });
  const trend = page.getByTestId("venue-meet-motors-trend");
  await page.getByTestId("venue-meet-motors").scrollIntoViewIfNeeded();
  await expect(trend).toBeVisible({ timeout: 30000 });

  // タブの並びは狭い順（1着率・2連率・3連率）。既定は2連率（オーナー 2026-12-16）
  expect(await trend.getByRole("tab").allTextContents()).toEqual(["1着率", "2連率", "3連率"]);
  await expect(trend.getByRole("tab", { name: "2連率" })).toHaveAttribute("aria-selected", "true");
  // 案E（オーナー 2026-12-18）: 描くのは選んだ号機の太線1本・平均の点線・真ん中半分の帯だけ。選ぶ前は表の1行目（最も強い31号機）。
  // 上位・下位の色分けと凡例は無い。右端の札は号機と「平均」だけ（値は %）
  await expect(trend.locator(".tl-s")).toHaveCount(1);
  await expect(trend.locator(".tl-s.is-picked .tl-core")).toHaveCount(1);
  await expect(trend.locator(".tl-swatches")).toHaveCount(0);
  expect((await trend.locator(".tl-end-mark").allTextContents()).sort()).toEqual(["31", "平均"].sort());
  for (const v of await trend.locator(".tl-end-value").allTextContents()) expect(v).toMatch(/^\d+\.\d%/);
  await expect(trend.locator(".tl-badge")).toHaveCount(0);

  await trend.getByRole("tab", { name: "1着率" }).click();
  await expect(trend.getByRole("tab", { name: "1着率" })).toHaveAttribute("aria-selected", "true");
  expect((await trend.locator(".tl-end-mark").allTextContents()).sort()).toEqual(["31", "平均"].sort());
  await trend.getByRole("tab", { name: "2連率" }).click();

  // 横軸は点のある最初の節（8/9）から、最後の節（9/20）まで。点の無い 7/12・7/26 の節は軸に出さない
  await expect(trend.locator(".tl-tick").filter({ hasText: "7/12" })).toHaveCount(0);
  await expect(trend.locator(".tl-tick").filter({ hasText: "8/9" })).toHaveCount(1);
  // 全機の真ん中半分の帯と平均の点線。定義は説明の1行の「?」の中
  await expect(trend.locator(".vmm-band")).toHaveCount(1);
  await expect(trend.locator(".vmm-avg")).toHaveCount(1);
  await expect(trend.locator(".vmm-caption")).toContainText("各節の終わりまでの通算");
  // 縦軸は値の幅に合わせる（0 から始めない）。頭は「%」付きで1つだけ（左の余白が足りず「00%」に切れた）。範囲の丸めは verify-venue-meet-cumulative.js が守る
  await expect(trend.locator(".tl-tick").filter({ hasText: /^\d+%$/ })).toHaveCount(1);
  expect(Number(await trend.locator(".tl-grid ~ .tl-tick").first().textContent())).toBeGreaterThan(0);

  // 押す前は案内、押すとその節の終わりまでの選んだ号機と平均の値（キーボードの End で最後の節）
  await expect(trend.locator(".tl-pick-hint").last()).toBeVisible();
  await trend.locator(".tl-frame").focus();
  await page.keyboard.press("End");
  await expect(trend.locator(".tl-pick-label")).toContainText("9/20（節の最終日）までの通算");
  // 単位（オーナー 2026-12-16「単位をつけていないのはなぜ？」）: 一覧は「31号機 69.5%」と「平均 36.0%」
  const items = await trend.locator(".tl-pick-values li").allTextContents();
  expect(items).toHaveLength(2);
  expect(items[0]).toMatch(/^31号機\d+\.\d%$/);
  expect(items[1]).toMatch(/^平均\d+\.\d%$/);
});
