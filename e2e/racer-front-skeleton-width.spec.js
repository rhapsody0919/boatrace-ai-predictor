import { test, expect } from "./fixtures.js";

/**
 * 選手ページの「前付けの傾向」の読み込み中の帯が、節の幅いっぱいに出ることを固定する
 * （表の中の短い帯の drt-skeleton の幅が勝つと、細い縦の棒になる）。走の読みの RPC は返さずに待たせる
 */

for (const width of [375, 1440]) {
  test(`${width}px: 読み込み中の帯は節の幅いっぱい`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route(/\/rest\/v1\/rpc\//, () => {});
    await page.goto("/racer/3941", { waitUntil: "domcontentloaded" });
    const section = page.getByTestId("racer-front-taking");
    const bar = section.locator(".racer-front-taking__skeleton");
    await expect(bar).toBeVisible();
    const box = await section.boundingBox();
    expect((await bar.boundingBox()).width).toBeGreaterThan(box.width * 0.8);
  });
}
