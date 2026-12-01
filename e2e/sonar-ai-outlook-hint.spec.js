// 龍神ソナーの「AIの見立て（補助）」は、見出しの下の説明と「見方」「注意」の箇条書きを見出しの「?」へ移し、
// 画面には期間と件数の札だけを残す。「?」の頭は「原因の断定ではない」（plan.md §14、G1 束8 R-82、オーナー承認 2026-12-01）
import { test, expect } from "./fixtures.js";
import { routeAnalogyV16 } from "./analogy-v16-fixture.js";
import { contribution } from "./analogy-contribution-fixture.js";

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

async function openOutlook(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "accepted");
    localStorage.setItem("boatai-user:analogy-finder-preview", "1");
  });
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await routeAnalogyV16(page, { preview: true });
  await page.route("**/api/analogy/contribution*", (route) => {
    const target = Number(new URL(route.request().url()).searchParams.get("target"));
    return route.fulfill({ json: contribution({ venue: 0, grade: "all", round: "all", target }) });
  });
  await page.goto(`/race/${DATE}-09-01`);
  await expect(page.getByText("テスト選手1").first()).toBeVisible({ timeout: 20000 });
  await page.locator(".race-tabs-btn", { hasText: "龍神ソナー" }).click();
  const ai = page.locator(".af-ai");
  await ai.locator("> summary").click();
  await expect(ai.locator(".af-ai-theme").first()).toBeVisible({ timeout: 20000 });
  return ai;
}

for (const width of [375, 1440]) {
  test(`${width}px: AIの見立ては名を短くし、説明は見出しの「?」、画面は期間と件数の札だけ`, async ({ page }) => {
    const ai = await openOutlook(page, width);
    await expect(ai.locator("> summary")).toHaveText("AIの見立て（補助）");
    const body = ai.locator(".af-ai-body");
    await expect(body.locator("> .af-sub")).toHaveText(/^.+・全国[\d,]+レース$/);
    for (const gone of ["AIが「この艇番", "見方", "注意", "原因の断定ではない", "向きははっきりしない"])
      await expect(body).not.toContainText(gone);
    await body.locator(".af-h3 .term-hint__button").click();
    const pop = page.locator(".term-hint__popover");
    await expect(pop).toContainText("原因の断定ではない");
    await expect(pop).toContainText("「それがあれば勝てる」という意味ではない");
    await expect(pop).toContainText("AI予想とは別の分析");
    // 断りを吹き出しの頭に置く。向きの文が無い行の理由も書く（ファン評価 2026-12-01 の P2）
    expect((await pop.innerText()).startsWith("AI予想とは別の分析です。原因の断定ではなく")).toBe(true);
    await expect(pop).toContainText("向きの文が無い項目は");
    await body.locator(".af-h3 .term-hint__button").click();
    // 3着以内に切り替えて見出しが2行に折れても、見出し（と「?」）が期間の札に重ならない
    await page.getByRole("region", { name: /龍神ソナー/ }).getByRole("button", { name: "3着以内" }).first().click();
    await expect(body.locator(".af-h3")).toContainText("3着以内");
    const [h, tag] = await Promise.all([
      body.locator(".af-h3").boundingBox(),
      body.locator("> .af-sub").boundingBox(),
    ]);
    expect(h.y + h.height).toBeLessThanOrEqual(tag.y + 0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
