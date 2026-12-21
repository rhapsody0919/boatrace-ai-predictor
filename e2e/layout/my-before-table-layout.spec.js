// /my のレースボードの展示の表の PC 表示。直前情報タブの表は PC で全幅に伸び、艇の列は等幅（race-detail-before-info-pc-layout）。
// 部品を 1344px に広げても同じ形（表は部品の内側いっぱい・艇の列は等幅で 240px 以内＝目安、根拠なし）。録画の日の戸田1R
import { test, expect } from "../fixtures.js";

test("/my の展示: PC で部品を全幅に広げても表は部品いっぱいで、艇の列は等幅・間延びしない", async ({ page }) => {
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
  const wrap = page.locator('[data-testid="my-race-before"] .drt-table-wrapper').first();
  await expect.poll(async () => (await table.boundingBox()).width, "表は部品の内側いっぱい（直前情報タブと同じ全幅）").toBeGreaterThan(part.width - 80);
  await expect.poll(async () => (await table.boundingBox()).width).toBeLessThanOrEqual(part.width);
  const cols = await table.locator("thead th").evaluateAll((ths) => ths.slice(1).map((t) => t.getBoundingClientRect().width));
  expect(cols.length, "艇は6列").toBe(6);
  expect(Math.max(...cols) - Math.min(...cols), "艇の列は等幅").toBeLessThan(4);
  expect(Math.max(...cols), "艇の列は間延びしない").toBeLessThanOrEqual(240);
  await expect(wrap).toBeVisible();
});
