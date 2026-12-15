// レース詳細のモータータブの末尾に、この会場の全モーターのランキング（分析の「モーターランキング」）への1行がある（取りまとめ 2026-12-15、オーナー「今節のモーターランキングへの動線があっても良い」）。
// 見た目は会場タブへの案内の1行と同じで、押せる範囲は高さ 44px
import { test, expect } from "./fixtures.js";
import { mockGeneration, raceId } from "./motorGenerationMock.js";

test("モータータブの末尾に、この会場のモーターランキングへの1行があり、押せる範囲が 44px 以上", async ({ page }) => {
  await mockGeneration(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/race/${raceId}?tab=motor`);
  await expect(page.locator(".motor-ranking-table")).toBeVisible({ timeout: 90000 });
  const link = page.getByTestId("race-motor-ranking-link").getByRole("link");
  await expect(link).toHaveText("この会場の全モーターの2連率の順位を開く →");
  // 会場コードはレースの会場（raceId の2つ目の数字）。分析のモーターランキングへ会場つきで開く
  await expect(link).toHaveAttribute("href", `/winning-technique?tab=motorranking&venue_code=${Number(raceId.split("-")[3])}`);
  const box = await link.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});
