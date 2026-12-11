// 枠別情報「決まり手傾向（全艇・直近90日）」の全国の目印（M2、オーナー承認 2026-12-11「決まり手傾向: 全国の縦の線と「全国 ◯%」を、全部の行に付けてよい」）。
// 全国は venue_technique_period_stats の period_days=90 を全会場分読む。値は page.route で差す
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 120_000 });

const RACE = "/race/2026-09-29-16-12";
// 全国: 1着 600×24。逃げ 55.0%・まくり 11.7%・差し 11.7%・まくり差し 11.7%・抜き 9.2%・恵まれ 0.8%
const COUNTS = { 逃げ: 330, まくり: 70, 差し: 70, まくり差し: 70, 抜き: 55, 恵まれ: 5 };
const rows = [];
for (let v = 1; v <= 24; v += 1) {
  for (const [t, k] of Object.entries(COUNTS)) {
    rows.push({ venue_code: v, winning_technique: t, race_count: k, total_races: 600, period_to: "2026-12-03" });
  }
}

const cardOf = (page) =>
  page
    .locator(".rwit-card")
    .filter({ has: page.locator(".rwit-card-title", { hasText: "決まり手傾向" }) })
    .first();

async function open(page) {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
  const card = cardOf(page);
  await expect(card.locator(".rwit-tech-row").first()).toBeVisible({ timeout: 30_000 });
  return card;
}

test("全部の決まり手の行に全国の縦の線と「全国 ◯%」を出し、全国は直近90日を読む 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  const periods = [];
  await page.route("**/rest/v1/venue_technique_period_stats*", (route) => {
    periods.push(new URL(route.request().url()).searchParams.get("period_days"));
    return route.fulfill({ json: rows });
  });
  const card = await open(page);
  const techRows = card.locator(".rwit-tech-row");
  const n = await techRows.count();
  // 行は増やさない。全国の値を持つ決まり手の行には全部、線と数字が1つずつ
  await expect(card.getByTestId("kimarite-national-line")).toHaveCount(n);
  await expect(card.locator(".rwit-national-value")).toHaveCount(n);
  const nige = techRows.filter({ has: page.locator(".rwit-tech-label", { hasText: /^逃げ$/ }) });
  await expect(nige.locator(".rwit-national-value")).toHaveText("全国 55.0%");
  expect(await nige.getByTestId("kimarite-national-line").evaluate((e) => e.style.left)).toBe("max(3px, 55%)");
  await expect(card.locator(".rwit-national-legend")).toHaveText("縦線＝全国");
  expect(periods).toContain("eq.90");
  // 「?」に全国の意味と期間（会場と同じ直近90日）
  await card.locator(".rwit-card-title .term-hint__button").click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover).toContainText("直近90日（会場・全国とも。全国は 2026/09/05〜2026/12/03・1着 14,400レース）");
  await expect(popover).toContainText("全国24会場の同じ直近90日で、1着になったレースのうち、その決まり手だった割合");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("全国の取得に失敗したら、線を黙って消さずに失敗を出し、会場の棒は出す", async ({ page }) => {
  await page.route("**/rest/v1/venue_technique_period_stats*", (route) =>
    route.fulfill({ status: 500, json: { message: "boom" } }),
  );
  const card = await open(page);
  await expect(card.getByRole("alert")).toContainText("全国の決まり手の割合を読み込めませんでした");
  await expect(card.getByTestId("kimarite-national-line")).toHaveCount(0);
  await expect(card.locator(".rwit-tech-row").first()).toBeVisible();
});
