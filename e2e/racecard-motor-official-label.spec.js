import { test, expect } from "./fixtures.js";
import { gotoAnalysisTabOnFixedDate } from "./smoke/helpers.js";

/**
 * 分析ツールの出走表データのモーターの行は、公式の出走表のモーター2連率（入れ替えから節の初日まで）なので、
 * 「モーター2連率（公式）」にする（データ出走表の「（公式・節の時点）」は列の狭いこの表で4行に折れるので短くした。部品化 T-29、オーナー 2026-12-07）。
 * 自社の過去90日の値（データ出走表「モーター2連率（過去90日）」）と、名前だけで見分けられるようにする。
 */
test.use({ viewport: { width: 375, height: 812 } });

test("出走表データ: モーターの行の名前は「モーター2連率（公式）」", async ({
  page,
}) => {
  await gotoAnalysisTabOnFixedDate(page, "racecard");
  const heads = page.locator(".rcd-table th.rcd-metric");
  await expect(heads.first()).toBeVisible({ timeout: 30000 });
  const labels = (await heads.allTextContents()).map((s) => s.trim());
  expect(labels).toContain("モーター2連率（公式）");
  expect(labels).not.toContain("モーター2連率");
});

for (const width of [1024, 1440, 1920]) {
  test(`出走表データ: ${width}px でも指標の名前が隣の1号艇の列にはみ出さない`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoAnalysisTabOnFixedDate(page, "racecard");
    const heads = page.locator(".rcd-table th.rcd-metric");
    await expect(heads.first()).toBeVisible({ timeout: 30000 });
    const overflows = await heads.evaluateAll((ths) =>
      ths
        .filter((th) => th.scrollWidth > th.clientWidth + 1)
        .map((th) => th.textContent),
    );
    expect(overflows).toEqual([]);
  });
}
