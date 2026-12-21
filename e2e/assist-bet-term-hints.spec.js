import { test, expect } from "./fixtures.js";
import { THINKING_ASSIST_RACE, routeThinkingAssistV16 } from "./thinking-assist-fixture.js";

// 買い目の予算・均等払戻・均等の「?」を開くと、termHints の文が出る（4言語の訳キー。例のレースは thinking-assist-fixture.js の固定データ）
const URL_ = `/race/${THINKING_ASSIST_RACE}/assist`;

test("マークシートの予算・均等払戻・均等の「?」を開くと説明が出る", async ({ page }) => {
  await routeThinkingAssistV16(page);
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto(URL_);
  const tab = page.getByRole("tablist", { name: "見方" }).getByRole("tab", { name: "買い目", exact: true });
  await tab.click({ timeout: 20000 });
  for (const [boat, pos] of [[1, 1], [2, 2], [3, 3], [4, 3]])
    await page.getByRole("button", { name: `${boat}号艇を${pos}着の候補に` }).click();
  await page.getByRole("button", { name: "マークシートを開く", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "マークシート" });
  const calc = sheet.locator(".ta-calc");
  await expect(calc).toBeVisible({ timeout: 20000 });
  const hints = calc.locator(".term-hint__button");
  await expect(hints, "予算・均等払戻・均等の3つ").toHaveCount(3);
  const expected = [/100円単位で、点数×100円に足りない/, /オッズが低い組ほど多く買う/, /どの組にも同じ金額を買う/];
  for (let i = 0; i < 3; i += 1) {
    await hints.nth(i).click();
    await expect(page.locator(".term-hint__popover").filter({ hasText: expected[i] }).first()).toBeVisible();
  }
});
