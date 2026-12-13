// スマホのレース詳細の1画面目に「AI に相談 ↓」を置き、押すとタブの中身の下にある AI用にコピーの帯へ動く。PC は帯がタブの上にあるので出さない（オーナー 2026-12-13）
import { test, expect } from "../fixtures.js";
import { openFixedRaceBeforeStart } from "./helpers.js";
import { routeAnalogyV16 } from "../analogy-v16-fixture.js";

const jump = (page) => page.getByRole("button", { name: "AI に相談" });

async function open(page, viewport) {
  await page.setViewportSize(viewport);
  await routeAnalogyV16(page, { preview: false });
  await openFixedRaceBeforeStart(page);
  await expect(page.locator(".ai-copy-btn-banner")).toBeVisible({ timeout: 15000 });
}

test.describe("AI用にコピー: スマホの1画面目の入口", () => {
  test("375px: 入口は1画面目にあり、押すと帯が画面に入る（上の固定の見出しに隠れない）", async ({ page }) => {
    test.setTimeout(120000);
    await open(page, { width: 375, height: 812 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const box = await jump(page).boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(812);
    expect(box.height).toBeGreaterThanOrEqual(44);
    const before = await page.locator(".ai-copy-banner").boundingBox();
    expect(before.y).toBeGreaterThan(812); // 帯は1画面目の外（タブの中身の下）
    await jump(page).click();
    await expect
      .poll(async () => (await page.locator(".ai-copy-btn-banner").boundingBox()).y, { timeout: 10000 })
      .toBeLessThan(812 - 44);
    const btn = await page.locator(".ai-copy-btn-banner").boundingBox();
    // 固定の見出し（ロゴの行）の下に出る。重なっていれば見出しの要素がボタンの中心を覆う
    const covered = await page.evaluate(
      ({ x, y }) => !document.elementFromPoint(x, y)?.closest(".ai-copy-banner"),
      { x: btn.x + btn.width / 2, y: btn.y + btn.height / 2 },
    );
    expect(covered).toBe(false);
  });

  test("1440px: 入口は出さない（帯がタブの上にある）", async ({ page }) => {
    test.setTimeout(120000);
    await open(page, { width: 1440, height: 900 });
    await expect(page.locator(".race-detail-page-v2 .back-link").first()).toBeVisible();
    await expect(jump(page)).toBeHidden();
  });
});
