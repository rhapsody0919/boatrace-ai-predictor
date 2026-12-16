// /my のレースボードの直前情報の表の PC 表示（案1.5 の C。部品を広げても表の列が間延びしない）。
// 1200px 以上で部品を 1344px に広げても、表は 640px 以内で左に寄る。録画の日の住之江2R の直前情報
import { test, expect } from "../fixtures.js";

test("/my の直前情報: PC で部品を全幅に広げても表は 640px 以内", async ({ page }) => {
  test.skip(page.viewportSize().width < 1200, "PC（1200px 以上）の決まり");
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:myRace", JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.before" }] }));
  });
  await page.goto("/my?race=2026-12-05-02-01", { waitUntil: "domcontentloaded" });
  const table = page.locator(".my-before__table");
  await expect(table).toBeVisible({ timeout: 30000 });
  await page.addStyleTag({ content: ".my-part{width:1344px !important;max-width:none !important;justify-self:start !important}" });
  await expect.poll(async () => (await table.boundingBox()).width).toBeLessThanOrEqual(641);
  const part = await page.locator(".my-part").first().boundingBox();
  expect(part.width, "部品は全幅のまま").toBeGreaterThan(900);
});
