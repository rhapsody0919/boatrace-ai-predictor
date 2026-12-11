import { test, expect } from "./fixtures.js";
import { routeAnalogyV16 } from "./analogy-v16-fixture.js";

/**
 * 龍神ソナーの類似レースのタブの見出しの「?」（オーナー承認 12/10 の型: 意味 → 集計期間 → 読み方）。
 * 類似レース・ほかの艇は？・今日と同じだった項目・着順の流れ・よく出た3連単の5つ。集計期間は facts の period
 * （録画では 2019-04-01〜2026-09-26。類似レースの応答は期間を持たない）。着順の流れの「見方」の折りたたみは「?」へ移したので出さない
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

const PERIOD = "集計期間: 2019/4/1〜2026/9/26";

async function openSimilar(page) {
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
  await section.getByRole("tab", { name: "類似レース" }).click();
  return section;
}

async function expectHint(page, button, title, reading) {
  await button.click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toBeVisible();
  await expect(pop).toContainText(title);
  await expect(pop).toContainText(PERIOD);
  // 読み方は文の直し（別の PR）で変わる語があるので、渡したときだけ見る
  if (reading) await expect(pop).toContainText(reading);
  await button.click();
  await expect(pop).toBeHidden();
}

test("類似レースのタブの5つの見出しの「?」に、意味・集計期間・読み方が出る", async ({ page }) => {
  const section = await openSimilar(page);
  const hintOf = (scope) => scope.locator(".term-hint__button").first();

  await expectHint(page, hintOf(section.locator("h3.af-h3", { hasText: "類似レース" }).filter({ hasNotText: "決まり方" })), "類似レースとは", "原因とは限らず");

  await section.getByTestId("analogy-sonar-boat-1").click();
  await expectHint(page, hintOf(section.locator("h4.af-h4", { hasText: "ほかの艇は？" })), "ほかの艇は？とは", "青が灰より高い項目");
  await section.getByTestId("analogy-sonar-boat-1").click();

  await section.locator("summary", { hasText: "今日と同じだった項目" }).click();
  await expectHint(
    page,
    hintOf(section.locator("p.af-sub", { hasText: "今日と同じだったレースの割合" })),
    "今日と同じだった項目とは",
    "薄い棒まで足すと",
  );

  await expectHint(page, hintOf(section.locator("h4.af-h4", { hasText: "着順の流れ" })), "着順の流れとは", "薄く全部描いている");
  await expectHint(page, hintOf(section.locator("h4.af-h4", { hasText: "よく出た3連単" })), "よく出た3連単とは", "%は、いま図に出しているレース");

  // 見方の折りたたみは「?」へ移した
  await expect(section.getByText("着順の流れの見方")).toHaveCount(0);
});

test("ソナーの凡例は、押すと近い5件が出る所を上下で言わない（PC では一覧が左の列に出る）", async ({ page }) => {
  const section = await openSimilar(page);
  await expect(section).toContainText("押す: 近い5件を一覧に出す");
  await expect(section).not.toContainText("近い5件を下に並べる");
});
