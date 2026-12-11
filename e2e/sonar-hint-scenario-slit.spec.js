import { test, expect } from "./fixtures.js";
import { routeAnalogyV16 } from "./analogy-v16-fixture.js";

/**
 * 龍神ソナーの展開シナリオ②（スタート）の「?」（オーナー承認 12/10 の型: 意味 → 集計期間 → 読み方）。
 * 見出し「スタートはどう並ぶ？」はスタートの形、今日のスタートの手がかりの見出しは手がかり（期間はシナリオの元の過去レース data.scenario.period）、
 * 展示後の「今日の展示との関係」の見出しは展示と本番の一致（期間は全国の exh_agreement.period）。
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

async function openSlitStep(page) {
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
  return { section, step: section.locator("#af-scn-s2") };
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

test("②の見出し・手がかりの見出しの「?」はシナリオの期間、展示後の「今日の展示との関係」の「?」は全国の一致の期間", async ({ page }) => {
  const { section, step } = await openSlitStep(page);
  await expectHint(page, step.locator("h3 .term-hint__button"), "スタートの形とは", "集計期間: 2019/4/1〜2026/9/26");
  await expectHint(
    page,
    step.locator("h4.af-h4", { hasText: "今日のスタートの手がかり" }).locator(".term-hint__button"),
    "今日のスタートの手がかりとは",
    "集計期間: 2019/4/1〜2026/9/26",
  );

  const after = section.getByRole("button", { name: "展示後（直前情報も）" });
  if (await after.count()) await after.click();
  await expectHint(
    page,
    step.locator("h4.af-h4", { hasText: "今日の展示との関係" }).locator(".term-hint__button"),
    "展示と本番の一致とは",
    "集計期間: 2026/4/10〜2026/9/26",
  );
});
