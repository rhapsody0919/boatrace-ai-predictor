import { test, expect } from "./fixtures.js";
import { button } from "./site-feedback-helpers.js";

/**
 * 読み進めた後に上の中身が縮んで（データの読み込み等）スクロール位置が動いても、利用者が戻していなければご意見ボックスのボタンを出さない。
 * e2e-live の / で、下へ読んだ後に当日のレースが描かれ scrollY が 600→270 に動き、ボタンが出直して落ち続けた（2026-11-25〜28）。
 * 再生では読み込みが速く位置がほぼ動かないので、上の中身を消して同じずれを起こす。
 */
test.use({ viewport: { width: 375, height: 812 } });

/** スクロールの通知と React の描き直しが済むまで待つ */
const settle = (page) =>
  page.evaluate(
    () =>
      new Promise((r) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => setTimeout(r, 100)),
        ),
      ),
  );

for (const [label, rebuild] of [
  ["上の中身が縮んでも", false],
  ["上の中身が縮み、見えている所も作り直されても", true],
]) {
  test(`下へ読んだ後に${label}ボタンを出さず、利用者が上へ戻せば出す`, async ({
    page,
  }) => {
    await page.goto("/");
    await expect(button(page)).toBeVisible({ timeout: 25000 });
    // 上に 400px の箱を置いてから読み進める（後で消して、上の中身が縮んだ形にする）
    await page.evaluate(() => {
      const box = document.createElement("div");
      box.id = "e2e-shrinking-block";
      box.style.height = "400px";
      document.body.prepend(box);
    });
    await settle(page);
    await page.mouse.wheel(0, 900);
    await expect(button(page)).toHaveClass(/is-mini/);
    await expect(button(page)).toBeHidden();

    const before = await page.evaluate(() => window.scrollY);
    await page.evaluate((rebuild) => {
      document.getElementById("e2e-shrinking-block").remove();
      // 読み込みの後の描き直しで、画面に見えている要素も別の物に替わる形
      if (rebuild) {
        const app = document.querySelector("#root > *");
        app.replaceWith(app.cloneNode(true));
      }
    }, rebuild);
    await settle(page);
    const after = await page.evaluate(() => window.scrollY);
    // 前提: 中身が縮んだことで、利用者の操作なしに位置が 40px 以上（RESTORE_AFTER_UP）上へ動いた
    expect(before - after).toBeGreaterThanOrEqual(40);
    await expect(button(page)).toHaveClass(/is-mini/);
    await expect(button(page)).toBeHidden();

    await page.mouse.wheel(0, -300);
    await expect(button(page)).toBeVisible();
  });
}
