// 浮いた「ご意見」のボタン（.site-fb-btn）が、1439px 以下の PC で下へ読み進めている間に本文の右端の字を隠さないこと
// （1200〜1366px で全幅のページの右端に重なっていた。オーナー 2026-12-11 の承認で、768px 以下の「下へ読み進める間は隠す」を 1439px 以下へ広げた）。
// 1440px 以上は今のまま、下へ読み進めるとアイコンだけになって見えている。
// 最下部の近くでは文字つきで出す（フッターに入口の無いページで、読み終えた所に入口が無くならないように、2026-12-11）
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

const PATH = "/races/2026-09-24"; // 一覧の右端の字が画面の右 16px まで届く全幅のページ

// 見えているボタンと重なる本文の字の要素（ボタンの中・ヘッダー・広告・フッターは除く）
function overlappedText(page) {
  return page.evaluate(() => {
    const b = document.querySelector(".site-fb-btn");
    const s = getComputedStyle(b);
    if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return [];
    const r = b.getBoundingClientRect();
    const hits = [];
    // 過去の日の一覧（PastVenueGridPage）には <main> が無いので、ページ全体から探す
    for (const e of document.querySelectorAll("p, td, th, li, span, a, h2, h3")) {
      if (e.closest(".site-fb, header, ins, footer") || !e.textContent.trim()) continue;
      const x = e.getBoundingClientRect();
      if (x.width === 0 || x.height === 0) continue;
      if (x.left < r.right && r.left < x.right && x.top < r.bottom && r.top < x.bottom) {
        hits.push(e.textContent.trim().slice(0, 20));
      }
    }
    return hits;
  });
}

async function scrollDown(page) {
  const btn = page.locator(".site-fb-btn");
  await expect(btn).toBeVisible({ timeout: 25000 });
  for (let i = 0; i < 4; i += 1) await page.mouse.wheel(0, 300);
  await expect(btn).toHaveClass(/is-mini/);
  // 縮む・消える動き（0.2秒）が終わってから測る
  await btn.evaluate((el) =>
    Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)),
  );
  return btn;
}

test.describe("ご意見のボタンと本文の右端（PC）", () => {
  test.beforeEach(() => {
    test.skip(test.info().project.name !== "layout-desktop", viewportSkipReason("幅は中で決める"));
    test.setTimeout(120000);
  });

  for (const width of [1200, 1280, 1439]) {
    test(`${width}px: 下へ読み進めている間は隠れ、本文の右端の字を隠さない。上へ戻すと文字つきで出る`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(PATH, { waitUntil: "domcontentloaded" });
      const btn = await scrollDown(page);
      expect(await overlappedText(page)).toEqual([]);
      await expect(btn).toBeHidden();
      await page.mouse.wheel(0, -300);
      await expect(btn).toBeVisible();
      await expect(btn.locator(".site-fb-btn-label")).toBeVisible();
    });
  }

  for (const [width, height] of [[1280, 800], [375, 812]]) {
    test(`${width}px: 下へ読んで隠れた後、End キーで最下部へ行くと文字つきで出る`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto(PATH, { waitUntil: "domcontentloaded" });
      const btn = await scrollDown(page);
      await expect(btn).toBeHidden();
      // 後から読み込まれる中身でページが伸びるので、最下部に着くまで End を押し直す
      await expect(async () => {
        await page.keyboard.press("End");
        await expect(btn).toBeVisible({ timeout: 2000 });
      }).toPass({ timeout: 30000 });
      await expect(btn.locator(".site-fb-btn-label")).toBeVisible();
    });
  }

  test("1440px: 下へ読み進めるとアイコンだけになって見えている（今のまま）", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.goto(PATH, { waitUntil: "domcontentloaded" });
    const btn = await scrollDown(page);
    await expect(btn).toBeVisible();
    expect((await btn.boundingBox()).width).toBeLessThanOrEqual(50);
  });
});
