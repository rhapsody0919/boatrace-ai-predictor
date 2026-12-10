// 龍神ソナーの「?」（差がつく材料の並べ方・類似レースの「どの艇が勝った？」「どう決まった？」・展開シナリオの③攻めと④の凡例）の頭に
// 「集計期間: 2019/4/1〜前日」の1行を出す（M2 は「?」の中の集計期間の1行だけを期間と数える、取りまとめ 12/10）。
// 類似レースの母集団は facts と同じ期間（v16_morning.py の pool）なので、similar の応答に無い期間は facts の period を使う
import { test, expect } from "./fixtures.js";
import { routeAnalogyV16 } from "./analogy-v16-fixture.js";

const DATE = "2026-09-22";
// 録画の facts・scenario の period（2019-04-01〜2026-09-26）
const PERIOD = "集計期間: 2019/4/1〜2026/9/26";
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({
  number: i,
  name: `テスト選手${i}`,
  grade: "B1",
  age: 30,
  winRate: 5.0,
  localWinRate: 5.0,
  motorNumber: i,
  motor2Rate: 35,
  boatNumber: i,
  boat2Rate: 35,
}));
const edgeData = {
  generatedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  races: [
    {
      raceId: `${DATE}-09-01`,
      venueCode: 9,
      venue: "津",
      raceNumber: 1,
      startTime: "23:50",
      raceGrade: "G1",
      raceStage: "準優勝戦",
      cancellationStatus: null,
      entries,
      predictions: null,
      exhibitionData: [],
      result: null,
    },
  ],
};

async function open(page) {
  test.slow();
  await page.setViewportSize({ width: 375, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "accepted");
    localStorage.setItem("boatai-user:analogy-finder-preview", "1");
  });
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await routeAnalogyV16(page, { preview: true });
  await page.route("**/api/analogy/contribution*", (route) =>
    route.fulfill({ json: { available: false, stageMissing: true } }),
  );
  await page.goto(`/race/${DATE}-09-01`);
  await expect(page.getByText("テスト選手1").first()).toBeVisible({ timeout: 20000 });
  await page.locator(".race-tabs-btn", { hasText: "龍神ソナー" }).click();
  return page.getByRole("region", { name: /龍神ソナー/ });
}

// 「?」を開き、集計期間の段の文を読んで閉じる
async function periodOf(page, button) {
  await button.click();
  const period = page.locator(".term-hint__popover .term-hint__period");
  await expect(period).toHaveCount(1);
  const text = (await period.textContent()).trim();
  await button.click();
  await expect(page.locator(".term-hint__popover")).toHaveCount(0);
  return text;
}

test("差がつく材料・類似レース・展開シナリオの「?」の頭に集計期間の1行", async ({ page }) => {
  const section = await open(page);
  await section.getByRole("tab", { name: "差がつく材料" }).click();
  const order = section.locator("h4.af-h4", { hasText: "差の大きい順" }).locator(".term-hint__button");
  expect(await periodOf(page, order)).toBe(PERIOD);

  await section.getByRole("tab", { name: "類似レース" }).click();
  const win = section.locator("h4.af-h4", { hasText: "どの艇が勝った？" }).locator(".term-hint__button");
  expect(await periodOf(page, win)).toBe(PERIOD);
  const tech = section.locator("h4.af-h4", { hasText: "どう決まった？" }).locator(".term-hint__button");
  expect(await periodOf(page, tech)).toBe(PERIOD);

  await section.getByRole("tab", { name: "展開シナリオ" }).click();
  await section.locator("#af-pat-kado").click();
  const attack = section.locator("#af-scn-s3 h3 .term-hint__button");
  expect(await periodOf(page, attack)).toBe(PERIOD);
  const key = section.locator(".af-key .term-hint__button").last();
  expect(await periodOf(page, key)).toBe(PERIOD);
});
