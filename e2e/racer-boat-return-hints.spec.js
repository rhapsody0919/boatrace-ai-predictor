import { test, expect } from "./fixtures.js";

// 枠番別回収率の偶然の幅・定義・読み方は本文の注でなく「?」に入れ、本文は凡例の1行だけ
// （plan.md §14、部品 P-23）
test("枠番別回収率の本文に偶然の幅の説明を置かず、「?」を開くと出る", async ({ page }) => {
  await page.goto("/racer/3941");
  const fold = page.locator(".rbr-fold");
  await fold.locator("summary").click({ timeout: 25000 });
  await expect(fold.locator(".rbr-trend-title")).toBeVisible();
  await expect(fold).not.toContainText("偶然によるもの");
  await expect(fold).not.toContainText("±40ポイント");
  await expect(fold).toContainText("薄い字の行は6走未満");
  await fold.locator(".racer-vc-note", { hasText: "薄い字の行は6走未満" }).locator("button").click();
  await expect(page.getByRole("note")).toContainText("±40ポイント");
});
