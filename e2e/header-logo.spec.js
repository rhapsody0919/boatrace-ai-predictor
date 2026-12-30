import { test, expect } from "./fixtures.js";

// ヘッダーのロゴは、表示の大きさに合わせて縮めた版を読む。public の原寸（1320×1405）は
// no-store の配信で、開くたびに全部を取り直していた
test("ヘッダーのロゴは縮めた版が読み込まれ、原寸の /logo-light.png は取りに行かない", async ({
  page,
}) => {
  const requested = [];
  page.on("request", (request) =>
    requested.push(new URL(request.url()).pathname),
  );
  await page.goto("/about");
  const logo = page.locator(".app-header .logo-mark");
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);

  const image = await logo.evaluate((i) => ({
    path: new URL(i.currentSrc).pathname,
    naturalHeight: i.naturalHeight,
    ratio: i.naturalWidth / i.naturalHeight,
    height: i.getBoundingClientRect().height,
    width: i.getBoundingClientRect().width,
  }));
  expect(image.path).not.toBe("/logo-light.png");
  expect(requested).not.toContain("/logo-light.png");
  // 画素は表示の3倍以上で、大きすぎない（表示の最大は TodaySheet の 44px）
  expect(image.naturalHeight).toBeGreaterThanOrEqual(image.height * 3);
  expect(image.naturalHeight).toBeLessThanOrEqual(44 * 3);
  expect(image.width / image.height).toBeCloseTo(image.ratio, 2);
});
