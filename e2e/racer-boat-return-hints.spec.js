import { test, expect } from "./fixtures.js";

// 枠番別回収率の偶然の幅・定義・読み方は本文の注でなく「?」に入れ、本文は凡例の1行だけ
// （plan.md §14、部品 P-23）。「?」は表の直下に置き、吹き出しは画面の中に収まる
for (const width of [375, 1440]) {
  test(`枠番別回収率の本文に偶然の幅の説明を置かず、「?」を開くと出る（${width}px）`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/racer/3941");
    const fold = page.locator(".rbr-fold");
    await fold.locator("summary").click({ timeout: 25000 });
    await expect(fold.locator(".rbr-trend-title")).toBeVisible();
    await expect(fold).not.toContainText("偶然によるもの");
    await expect(fold).not.toContainText("±40ポイント");
    // 操作の案内は本文に残す
    await expect(fold).toContainText("図を押すと、その走の値が上に出ます");
    const legend = fold.locator(".racer-vc-note", { hasText: "薄い字の行は6走未満" });
    // 表の直下（推移の図より前）
    await expect(fold.locator(".table-wrapper + .racer-vc-note")).toHaveText(/薄い字の行は6走未満/);
    await legend.locator("button").click();
    const note = page.getByRole("note");
    await expect(note).toContainText("±40ポイント");
    const box = await note.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  });
}
