// /today「今日の注目レース」を、注意度で選んだ「1号艇が崩れやすいレース」の形で出す（選び方は verify-featured-race-pick.js）。
// 選んだ基準の1行・注意度の数字と意味・断りが数字の札の直下にあること、横にはみ出さないこと、詳細への導線が1つであることを見る
import { test, expect } from "../fixtures.js";
import { gotoAndSettle } from "./helpers.js";
import { OVERFLOW_TOLERANCE_PX } from "./helpers.js";

test.describe("レイアウト: /today の注目レース（注意度で選ぶ）", () => {
  test("基準の1行・注意度の意味・断りが並び、横にはみ出さない", async ({ page }) => {
    test.setTimeout(240000);
    await gotoAndSettle(page, "/today");
    const card = page.getByRole("region", { name: "今日の注目レース", exact: true });
    await expect(card).toBeVisible({ timeout: 60000 });
    await expect(card).toHaveClass(/featured-race--storm/);
    await expect(card.locator(".featured-race__why")).toContainText("1号艇が崩れやすいレースの上位から");
    await expect(card).toContainText("1号艇が1着を逃した割合");
    await expect(card.locator(".featured-race__disclaimer")).toContainText("保証するものではありません");
    await expect(card.locator('a[href^="/race/"]')).toHaveCount(1);
    // 断りは数字の札（stats）の直後、結果の欄の前にある
    const order = await card.locator(".featured-race__body").evaluate((b) => [...b.children].map((c) => c.className.split(" ")[0]));
    expect(order.indexOf("featured-race__disclaimer")).toBe(order.indexOf("featured-race__stats") + 1);
    // 結果の取得前（取得中・失敗）は結果の欄ごと高さ0で、断りの下に空きを残さない。取れていれば結果の行が入っている
    const result = card.locator(".featured-race__result");
    if (await result.isVisible()) {
      await expect(result.locator(".digest-result:not(.digest-result--wait)")).toHaveCount(1);
    } else {
      const gap = await card.evaluate((el) => {
        const bottomOf = (sel) => el.querySelector(sel).getBoundingClientRect().bottom;
        return el.getBoundingClientRect().bottom - Math.max(bottomOf(".featured-race__cta"), bottomOf(".featured-race__disclaimer"));
      });
      expect(gap).toBeLessThan(40);
    }
    const over = await card.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(over).toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);
    const bodyOver = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(bodyOver).toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);
  });
});
