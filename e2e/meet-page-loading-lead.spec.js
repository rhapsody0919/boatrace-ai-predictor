import { test, expect } from "./fixtures.js";

// 取得待ちの節ページが読み込み中の札だけにならず、どの節かを文で出す。
// 検索のクローラーが描画の途中を見ても中身の無いページ（ソフト404）に読まれないための固定
test("節は取得待ちでも、どの節のページかを文で出す", async ({ page }) => {
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  let requested = false;
  await page.route(/\/rest\/v1\//, async (route) => {
    if (new URL(route.request().url()).pathname.endsWith("/race_series")) {
      requested = true;
    }
    await held;
    await route.abort();
  });
  try {
    await page.goto("/venue/16/meet/2026-09-28", { waitUntil: "domcontentloaded" });
    await expect.poll(() => requested).toBe(true);
    const lead = page.locator(".meet-page__lead");
    await expect(lead).toContainText("児島");
    await expect(lead).toContainText("9/28開幕の節");
    await expect(lead).toContainText("得点率ランキング");
    // 画面内には「競艇」を出さない
    await expect(lead).not.toContainText("競艇");
    await expect(page.locator(".meet-ranking__table")).toHaveCount(0);
  } finally {
    release();
  }
});
