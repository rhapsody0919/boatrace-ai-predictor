import { test, expect } from "./fixtures.js";

// 進入コースの絞り込みの定義と集計期間は、選んだ後の本文の注でなく「進入コース」の横の「?」に入れる
// （plan.md §14、部品 P-24）
for (const width of [375, 1440]) {
  test(`進入コースを選んでも本文に期間の注を出さず、「?」に定義と集計期間がある（${width}px）`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/racer/3941");
    const select = page.locator("#vc-course");
    await expect(select).toBeVisible({ timeout: 25000 });
    await select.selectOption("1");
    const filter = page.locator(".racer-vc-filter");
    await expect(filter).not.toContainText("進入が分かった走だけ");
    await page.locator("label[for=vc-course] button").click();
    const note = page.getByRole("note");
    await expect(note).toContainText("前付けがあると枠番と違います");
    await expect(note).toContainText(/集計期間.*以降/);
    // 吹き出しは画面の中に収まる（ファン評価 2026-12-07 の切れの疑い）
    const box = await note.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  });
}
