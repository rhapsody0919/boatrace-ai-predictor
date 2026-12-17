// /grandprix の右下の「ご意見」ボタン（.site-fb-btn）が、375px で開いた直後・上へ戻した時に、賞金の表などの本文の字に重ならないこと
// （出場18人の表の賞金の数字に重なっていた。オーナーの取りまとめ 2026-12-17）。1023px 以下は読み終えた所（最下部）だけに出す（/grandprix にはフッターが無く、入口はこのボタンだけ）
import { test, expect } from "../fixtures.js";

function overlappedText(page) {
  return page.evaluate(() => {
    const b = document.querySelector(".site-fb-btn");
    const s = getComputedStyle(b);
    if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return [];
    const r = b.getBoundingClientRect();
    const hits = [];
    for (const e of document.querySelectorAll("p, td, th, li, span, a, h1, h2, h3, dd, dt")) {
      if (e.closest(".site-fb, header, ins, footer") || !e.textContent.trim()) continue;
      const x = e.getBoundingClientRect();
      if (x.width === 0 || x.height === 0) continue;
      if (x.left < r.right && r.left < x.right && x.top < r.bottom && r.top < x.bottom) hits.push(e.textContent.trim().slice(0, 20));
    }
    return hits;
  });
}

test.describe("レイアウト: /grandprix のご意見ボタンと本文", () => {
  test("375px: 開いた直後・下へ読み進めた後・上へ戻した後は本文に重ならず（出ない）、最下部では文字つきで出る", async ({ page }) => {
    test.skip(page.viewportSize().width !== 375, "スマホの幅だけ");
    test.setTimeout(120000);
    await page.goto("/grandprix", { waitUntil: "domcontentloaded" });
    await expect(page.locator('main.gp-page section[aria-labelledby="gp-wins-h"] .gpw-racer')).toHaveCount(18, { timeout: 60000 });
    const btn = page.locator(".site-fb-btn");
    const settle = () => btn.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));

    // 開いた直後に、本文の字を隠さない
    expect(await overlappedText(page), "開いた直後").toEqual([]);
    // 賞金の表まで下へ読み進めた後、少し上へ戻しても同じ
    for (let i = 0; i < 6; i += 1) {
      await page.mouse.wheel(0, 250);
      expect(await overlappedText(page), `下へ ${i + 1} 回目`).toEqual([]);
    }
    await page.mouse.wheel(0, -200);
    await settle();
    expect(await overlappedText(page), "上へ戻した後").toEqual([]);

    // 読み終えた所（最下部）では、読み終えた人の入口として文字つきで出る
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(btn).toBeVisible();
    await settle();
    await expect(btn.locator(".site-fb-btn-label")).toBeVisible();
  });
});
