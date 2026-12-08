// 「AI用にコピー」の買い目の相談は、券種・形・点数を指定して買い目の一覧・理由・外れる条件・見送りまで AI に求める（オーナー 2026-12-08）
import { test, expect } from "../fixtures.js";
import { openFixedRaceBeforeStart } from "./helpers.js";
import { routeAnalogyV16 } from "../analogy-v16-fixture.js";

test.describe("AI用にコピー: 買い目の相談", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("買い目の相談を選んでコピーすると、既定の 3連単・8点以内の買い目と見送り・断りが入る", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await routeAnalogyV16(page, { preview: false });
    await openFixedRaceBeforeStart(page);
    await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
    await page.locator(".ai-copy-banner__summary .ai-copy-banner__toggle").click();
    await page.getByRole("radio", { name: "買い目の相談" }).click();
    await expect(page.locator(".ai-copy-banner__summary")).toContainText("買い目の相談");
    await page.locator(".ai-copy-btn-banner").click();
    await expect(page.getByRole("status")).toContainText("コピーしました");
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain("3連単の買い目");
    expect(text).toContain("8点以内");
    expect(text).toContain("見送り");
    expect(text).toContain("外れる条件");
    expect(text).not.toContain("買い目を自分で決めるための材料");
    expect(text).toContain("結果を保証するものではありません");
  });
});
