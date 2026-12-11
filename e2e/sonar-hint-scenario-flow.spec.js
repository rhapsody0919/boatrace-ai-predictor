import { test, expect } from "./fixtures.js";
import { analogyV16Scenario, routeAnalogyV16 } from "./analogy-v16-fixture.js";

/**
 * 龍神ソナーの展開シナリオ④（着順の流れ・よく出た3連単）の見出しの「?」（オーナー承認 12/10 の型）。
 * 中は 意味 → 集計期間（シナリオの元の過去レースの期間 data.scenario.period）→ 読み方。期間が無い応答では期間の行を出さない。
 * 録画（analogy-v16-fixture）の応答は scenario.period＝2019-04-01〜2026-09-26 を持つ。無い場合は消して差し替える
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

async function openScenario(page, { period }) {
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
  if (!period) {
    // 後に足した route が先に当たる
    await page.route("**/api/analogy/scenario/**", (route) => {
      const json = analogyV16Scenario();
      delete json.scenario.period;
      return route.fulfill({ json });
    });
  }
  await page.goto(`/race/${DATE}-09-01`);
  await expect(page.getByText("テスト選手1").first()).toBeVisible({ timeout: 20000 });
  await page.locator(".race-tabs-btn", { hasText: "龍神ソナー" }).click();
  const section = page.getByRole("region", { name: /龍神ソナー/ });
  await section.getByRole("tab", { name: "展開シナリオ" }).click();
  return section.getByRole("tabpanel");
}

const heading = (panel, text) => panel.locator("h4.af-h4", { hasText: text });

async function popoverOf(page, panel, text) {
  await heading(panel, text).locator(".term-hint__button").click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toBeVisible();
  return pop;
}

test("着順の流れ・よく出た3連単の見出しの「?」に、意味・集計期間・読み方が出る", async ({ page }) => {
  const panel = await openScenario(page, { period: true });

  const flow = await popoverOf(page, panel, "着順の流れ");
  await expect(flow).toContainText("着順の流れとは");
  await expect(flow).toContainText("集計期間: 2019/4/1〜2026/9/26");
  await expect(flow).toContainText("薄く全部描いている");
  await heading(panel, "着順の流れ").locator(".term-hint__button").click();

  const tri = await popoverOf(page, panel, "よく出た3連単");
  await expect(tri).toContainText("よく出た3連単とは");
  await expect(tri).toContainText("集計期間: 2019/4/1〜2026/9/26");
  await expect(tri).toContainText("件数の多い順。%は、いま図に出しているレース");
});

test("応答に期間が無いときは、「?」に集計期間の行を出さない", async ({ page }) => {
  const panel = await openScenario(page, { period: false });
  const tri = await popoverOf(page, panel, "よく出た3連単");
  await expect(tri).toContainText("よく出た3連単とは");
  await expect(tri).not.toContainText("集計期間");
});
