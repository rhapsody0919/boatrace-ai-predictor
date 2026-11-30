import { test, expect } from "./fixtures.js";
import { button } from "./site-feedback-helpers.js";

/**
 * 上の中身が縮み、見えている要素も作り直されたとき、スクロールの通知が高さの変化の通知（ResizeObserver）より先に来ても
 * ご意見ボックスのボタンを出さない。site-feedback-layout-shift.spec.js の「作り直され」が、#3911 の CI（e2e-shard 5/5）で
 * 2回とも落ちた（手元では通る）。通知の順に依らないことを、ResizeObserver の通知を遅らせて決定的に確かめる。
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

test("高さの変化の通知が遅れても、上の中身が縮んで作り直されただけではボタンを出さず、利用者が上へ戻せば出す", async ({
  page,
}) => {
  // ResizeObserver の通知を 500ms 遅らせ、スクロールの通知が必ず先に来るようにする
  await page.addInitScript(() => {
    const Native = window.ResizeObserver;
    window.ResizeObserver = class extends Native {
      constructor(cb) {
        super((entries, ro) => setTimeout(() => cb(entries, ro), 500));
      }
    };
  });
  await page.goto("/");
  await expect(button(page)).toBeVisible({ timeout: 25000 });
  // 上に 400px の箱を置いてから読み進める（後で消して、上の中身が縮んだ形にする）
  await page.evaluate(() => {
    const box = document.createElement("div");
    box.id = "e2e-shrinking-block";
    box.style.height = "400px";
    document.body.prepend(box);
  });
  await page.waitForTimeout(700);
  await page.mouse.wheel(0, 900);
  await expect(button(page)).toHaveClass(/is-mini/);
  await expect(button(page)).toBeHidden();

  const before = await page.evaluate(() => window.scrollY);
  await page.evaluate(() => {
    document.getElementById("e2e-shrinking-block").remove();
    const app = document.querySelector("#root > *");
    app.replaceWith(app.cloneNode(true));
  });
  await settle(page);
  const after = await page.evaluate(() => window.scrollY);
  // 前提: 中身が縮んだことで、利用者の操作なしに位置が 40px 以上（RESTORE_AFTER_UP）上へ動いた
  expect(before - after).toBeGreaterThanOrEqual(40);
  await expect(button(page)).toHaveClass(/is-mini/);
  await expect(button(page)).toBeHidden();
  // 遅れた通知が届いた後も隠れたまま
  await page.waitForTimeout(700);
  await expect(button(page)).toHaveClass(/is-mini/);

  await page.mouse.wheel(0, -300);
  await expect(button(page)).toBeVisible();
});
