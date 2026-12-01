// 6艇のコース別の差の棒で、偶然の幅を超えた差（緑・赤）は太く、区別できない差（灰）は細く描く。
// ▲▼ を外した後、色を見分けにくい人にも「偶然の幅を超えた」が太さで分かるようにする（plan.md §14、意味づけ 2026-11-30）。
import { test, expect } from "./fixtures.js";
import { stubRacerScopedRuns, runDates } from "./racer-scoped-stub.js";

const RACE = "/race/2026-09-27-02-11";
// 1コースの3期の [走数, 1着]。全国 55.2% と比べ、90/120 は偶然の幅を超え、63/102 は収まる（race-detail-six-boat-compare-bar と同じ値）
const CASES = {
  good: [
    [40, 30],
    [40, 30],
    [40, 30],
  ],
  unclear: [
    [35, 20],
    [30, 20],
    [37, 23],
  ],
};
const TERMS = [
  ["2024-11-01", "2025-04-30"],
  ["2025-05-01", "2025-10-31"],
  ["2025-11-01", "2026-04-30"],
];

async function barHeight(page, kind) {
  await page.route("**/rest/v1/racer_period_stats?*", (route) =>
    route.fulfill({
      json: CASES[kind].map(([n, p1], i) => ({
        period_year: 2025 + Math.ceil(i / 2),
        period_no: i === 1 ? 1 : 2,
        calc_from: TERMS[i][0],
        calc_to: TERMS[i][1],
        starts: 100,
        c1_entries: n,
        c1_p1: p1,
        c1_p2: 0,
        c1_p3: 0,
      })),
    }),
  );
  await page.route("**/rest/v1/rpc/get_course_win_rate_baseline", (route) =>
    route.fulfill({
      json: {
        terms: TERMS.map(([calc_from, calc_to]) => ({ calc_from, calc_to })),
        national: { 1: { winRate: 55.2 } },
      },
    }),
  );
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  const bar = page
    .locator(".six-boat-course tbody tr")
    .nth(0)
    .locator(".compare-bar");
  await expect(bar).toHaveClass(new RegExp(`compare-bar--${kind}`), {
    timeout: 30000,
  });
  return (await bar.locator(".compare-bar__bar").boundingBox()).height;
}

// 太さは CSS の高さ（緑・赤 10px、灰 4px）。2本を同じ画面に並べられないので、それぞれの録画で高さを測る
test("偶然の幅を超えた緑の棒は太い（10px）", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  expect(await barHeight(page, "good")).toBeGreaterThanOrEqual(9);
});

test("偶然の幅と区別できない灰の棒は細い（緑の半分以下）", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  expect(await barHeight(page, "unclear")).toBeLessThanOrEqual(5);
});

test("当地は判定していないので、灰でも細くしない（太さは緑と同じ）", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  // 1号艇の選手が会場02・1コースで12走・1着11。会場平均 30.0% より大きく上でも判定しない
  await stubRacerScopedRuns(
    page,
    runDates(12).map((date, i) => ({
      date,
      venue: 2,
      course: 1,
      rank1: i < 11 ? 1 : 2,
      technique: i < 11 ? "逃げ" : "差し",
    })),
  );
  await page.route("**/rest/v1/rpc/get_course_win_rate_baseline", (route) =>
    route.fulfill({
      json: {
        terms: TERMS.map(([calc_from, calc_to]) => ({ calc_from, calc_to })),
        national: { 1: { winRate: 55.2 } },
        venue: {
          from: "2025-12-01",
          to: "2026-09-26",
          byCourse: { 1: { winRate: 30.0 } },
        },
      },
    }),
  );
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  const table = page.locator(".six-boat-course");
  await table.getByRole("button", { name: "当地", exact: true }).click();
  const bar = table.locator("tbody tr").nth(0).locator(".compare-bar");
  await expect(bar).toHaveClass(/compare-bar--unjudged/, { timeout: 30000 });
  expect(
    (await bar.locator(".compare-bar__bar").boundingBox()).height,
  ).toBeGreaterThanOrEqual(9);
});
