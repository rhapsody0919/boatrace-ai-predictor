import { test, expect } from "./fixtures.js";
import { mockGeneration, raceId } from "./motorGenerationMock.js";

// モータ情報タブは開いた最初から、今の値（6基の一覧）の下に推移の図を出す（オーナー 2026-12-12「時系列のグラフはデフォルトで表示」）。
// 2択の札は無く、一覧（前検・会場内順位・機力指数）も残る。図の高さは 200（一覧と並べるため低くした）
for (const width of [375, 1440]) {
  test(`押さずに一覧の下に推移の図が出る ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockGeneration(page);
    await page.goto(`/race/${raceId}?tab=motor`);
    const box = page.locator(".motor-condition-container");
    await expect(box.locator(".mtc-now-head .trc-title")).toHaveText("6基の今の値", { timeout: 30000 });
    await expect(box.locator(".trc-tab")).toHaveCount(0);
    const table = box.locator(".motor-ranking-table");
    await expect(table).toBeVisible();
    await expect(box.locator(".trc-head .trc-title")).toHaveText("2連率の推移");
    const chart = box.locator(".mtc-chart");
    await expect(chart).toBeVisible({ timeout: 30000 });
    const t = await table.boundingBox();
    const c = await chart.boundingBox();
    expect(c.y, "推移は一覧の下").toBeGreaterThan(t.y + t.height);
    // 指標の札は推移の題の下（上の一覧を切り替える札に見せない。ファン評価 12/12）
    const head = await box.locator(".trc-head").boundingBox();
    const chips = await box.locator(".mtc-chips").boundingBox();
    expect(chips.y, "札は推移の題の下").toBeGreaterThan(head.y);
    expect(Number((await chart.getAttribute("viewBox")).split(" ")[3]), "図の高さ").toBe(200);
  });
}
