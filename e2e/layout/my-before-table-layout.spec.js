// /my のレースボードの展示の表の PC 表示。部品を 1344px に広げても、表は部品の中に収まる（はみ出さない）。録画の日の戸田1R の直前情報
import { test, expect } from "../fixtures.js";

test("/my の展示: PC で部品を全幅に広げても表は部品の中に収まる", async ({ page }) => {
  test.skip(page.viewportSize().width < 1200, "PC（1200px 以上）の決まり");
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.before" }] }));
  });
  await page.goto("/my?race=2026-12-05-02-01", { waitUntil: "domcontentloaded" });
  const table = page.locator('[data-testid="my-race-before"] .drt-table');
  await expect(table).toBeVisible({ timeout: 30000 });
  await page.addStyleTag({ content: ".my-part{width:1344px !important;max-width:none !important;justify-self:start !important}" });
  const part = await page.locator(".my-part").first().boundingBox();
  expect(part.width, "部品は全幅のまま").toBeGreaterThan(900);
  await expect.poll(async () => (await table.boundingBox()).width).toBeLessThanOrEqual(part.width);
});
