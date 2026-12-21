import { test, expect } from "./fixtures.js";
import { routeAnalogyV16 } from "./analogy-v16-fixture.js";

/**
 * 龍神ソナーの展開シナリオ①（進入）の「?」（オーナー承認 12/10 の型: 意味 → 集計期間 → 読み方）。
 * 見出し「進入はどうなる？」は進入の型（期間はシナリオの元の過去レース data.scenario.period）、
 * 展示後の「展示 → 本番も」の出典の行の末は展示と本番の一致（期間は全国の exh_agreement.period）。
 * 録画（analogy-v16-fixture）は scenario.period＝2019-04-01〜2026-09-26、exh_agreement.period＝2026-04-10〜2026-09-26
 */

const DATE = "2026-09-22";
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

async function openEntryStep(page) {
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "accepted");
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
  const section = page.getByRole("region", { name: /龍神ソナー/ });
  await section.getByRole("tab", { name: "展開シナリオ" }).click();
  return { section, step: section.locator("#af-scn-s1") };
}

async function expectHint(page, button, title, period) {
  await button.click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toBeVisible();
  await expect(pop).toContainText(title);
  await expect(pop).toContainText(period);
  await button.click();
  await expect(pop).toBeHidden();
}

test("①の見出しの「?」は進入の型、展示後の一致の行の「?」は展示と本番の一致（期間はそれぞれの元）", async ({ page }) => {
  const { section, step } = await openEntryStep(page);
  await expectHint(
    page,
    step.locator("h3 .term-hint__button"),
    "進入の型とは",
    "集計期間: 2019/4/1〜2026/9/26",
  );

  const after = section.getByRole("button", { name: "展示後（直前情報も）" });
  if (await after.count()) await after.click();
  await expectHint(
    page,
    step.locator("p.af-foot", { hasText: "全国・" }).locator(".term-hint__button"),
    "展示と本番の一致とは",
    "集計期間: 2026/4/10〜2026/9/26",
  );
});
