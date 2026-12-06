import { test, expect } from "./fixtures.js";
import { button } from "./site-feedback-helpers.js";

/**
 * 768px のトップで下へ読む間にご意見ボックスのボタンを隠すことを、測る目印が差し替わっても守る（2026-12-07）。
 *
 * 移動量は画面の中ほどの要素（目印）が動いた量で測る。トップの並びを変えた（#4373）後、768px の中ほどは
 * 締切の欄の仮の枠になり、取得が届くと枠が別の要素に差し替わって高さも変わる。それが下へ読んだ直後に
 * 重なると、読んだ分を描き直しのずれと見なして捨て、ボタンが隠れなかった（e2e の
 * site-feedback-hide-on-scroll の 768px が4回中2回落ちた）。ここでは差し替えとスクロールを同じ瞬間に起こして固定する。
 */
test.use({ viewport: { width: 768, height: 1024 } });

test("768px の /: 目印が差し替わって高さが変わった直後に下へ読んでも隠れる", async ({ page }) => {
  await page.goto("/");
  await expect(button(page)).toBeVisible({ timeout: 25000 });
  // 画面の中ほどに仮の枠を差し込み、測る目印にさせる（React の持つ要素は差し替えない）
  await page.evaluate(async () => {
    const el = document
      .elementsFromPoint(innerWidth / 2, innerHeight / 2)
      .find((e) => e !== document.body && e !== document.documentElement);
    const box = document.createElement("div");
    box.id = "e2e-anchor-placeholder";
    box.style.height = "800px";
    el.before(box);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  const picked = await page.evaluate(() =>
    document.elementsFromPoint(innerWidth / 2, innerHeight / 2).some((e) => e.id === "e2e-anchor-placeholder"),
  );
  expect(picked, "仮の枠が画面の中ほどにある").toBe(true);
  // 取得が届いたときと同じく、枠を高さの違う要素に差し替え、同じ瞬間に下へ読む
  await page.evaluate(() => {
    const next = document.createElement("div");
    next.style.height = "1100px";
    document.getElementById("e2e-anchor-placeholder").replaceWith(next);
    window.scrollBy(0, 600);
  });
  await expect(button(page)).toHaveClass(/is-mini/);
  await expect(button(page)).toBeHidden();
});
