// 月別アーカイブ（/accuracy/history）の比較表は、回収率を固定の線（100%・90%）で塗らず、スマホはモデル名の列を左に固定して「›」で送れる（G4 T-42）
import { test, expect } from "./fixtures.js";

const COLORED = ".mct-recovery-good, .mct-recovery-ok, .mct-recovery-bad";

async function openTable(page) {
  await page.goto("/accuracy/history", { waitUntil: "domcontentloaded" });
  const hint = page.locator(".mct-hint").first();
  await expect(hint.locator(".mct-table td.mct-recovery").first()).toBeVisible({ timeout: 30000 });
  return hint;
}

test.describe("月別アーカイブの比較表（G4 T-42）", () => {
  test("回収率のマスに色のクラスが付かない", async ({ page }) => {
    await openTable(page);
    await expect(page.locator(COLORED)).toHaveCount(0);
    const classes = await page
      .locator(".mct-table td.mct-recovery")
      .evaluateAll((els) => els.map((e) => e.className.trim()));
    expect(classes.length).toBeGreaterThan(0);
    for (const c of classes) expect(c).toBe("mct-recovery");
  });

  test("375px では「›」で右に続くことを示し、送るとモデル名の列が左に残って「‹」が出る", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const hint = await openTable(page);
    await expect(hint).toHaveClass(/has-more/);
    const more = hint.locator(".hscroll-more");
    await expect(more).toBeVisible();

    const name = hint.locator(".mct-table tbody th.mct-model-name").first();
    const before = await name.boundingBox();
    await more.click();
    await expect(hint.locator(".hscroll-less")).toBeVisible();
    const scrolled = await hint.locator(".mct-scroll-container").evaluate((e) => e.scrollLeft);
    expect(scrolled).toBeGreaterThan(0);
    const after = await name.boundingBox();
    expect(Math.abs(after.x - before.x), "モデル名の列は左に固定").toBeLessThan(2);
  });

  test("1440px では表が収まり、「›」を出さない", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const hint = await openTable(page);
    await expect(hint.locator(".hscroll-more")).toHaveCount(0);
  });
});
