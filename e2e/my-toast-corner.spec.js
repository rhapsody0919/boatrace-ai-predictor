// /my の知らせ（トースト）: PC（1200px 以上）では左下の角、スマホは今までどおり下の中央。パネルの中身（締切の時刻など）に重ならない
import { test, expect } from "./fixtures.js";

for (const [width, corner] of [[375, false], [1440, true]]) {
  test(`${width}px: ＋パネルで決定した後の知らせは${corner ? "左下の角" : "下の中央"}に出る`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
    await page.goto("/my", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "＋ パネル", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 20000 });
    const rows = page.getByTestId("my-add-board").locator("li");
    const a = await rows.nth(0).getByRole("button", { name: "並びを動かす" }).boundingBox();
    const b = await rows.nth(1).boundingBox();
    await page.mouse.move(a.x + 22, a.y + 22);
    await page.mouse.down();
    await page.mouse.move(b.x + 60, b.y + b.height - 6, { steps: 6 });
    await page.mouse.up();
    await page.getByRole("button", { name: "決定" }).click();
    const toast = page.getByRole("status").filter({ hasText: "ボードを変えた" });
    await expect(toast).toBeVisible();
    const box = await toast.boundingBox();
    const centerX = box.x + box.width / 2;
    if (corner) {
      expect(box.x).toBeLessThan(40); // 左の角
      expect(box.x + box.width).toBeLessThan(width / 2); // 中央に掛からない
    } else {
      expect(Math.abs(centerX - width / 2)).toBeLessThan(4); // 中央のまま
    }
    expect(box.y + box.height).toBeGreaterThan(900 - 120); // 下端
  });
}
