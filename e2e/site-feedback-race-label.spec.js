import { test, expect } from "./fixtures.js";
import { RACE_PATH, button } from "./site-feedback-helpers.js";

// レース詳細のスマホ幅でも、ご意見の入口は文字つきで、AI用にコピーの欄の文字に被らない。
// 丸い吹き出しの絵だけだと AI の入口と取り違えられた。訳の長い言語でも細い札のまま
test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

for (const [prefix, label] of [["", "ご意見"], ["/en", "Feedback"], ["/zh-TW", "意見"], ["/ko", "의견"]]) {
  test(`${prefix || "/ja"}: レース詳細の札は「${label}」の文字つきで、幅24px・下部ナビの上`, async ({ page }) => {
    await page.goto(`${prefix}${RACE_PATH}`);
    const nav = page.locator(".race-bottom-nav");
    await expect(nav).toBeVisible({ timeout: 25000 });
    await expect(button(page)).toHaveText(label);
    // 落ちたときに理由（読み進めて隠れた・表示なし・大きさ0）が読めるように、状態ごと待つ
    await expect
      .poll(() =>
        button(page).evaluate((b) => {
          const label = b.querySelector(".site-fb-btn-label");
          const { visibility, display } = getComputedStyle(b);
          return { visibility, display, className: b.className, scrollY: window.scrollY, labelBox: label.getBoundingClientRect().width > 0 };
        }),
      )
      .toMatchObject({ visibility: "visible", labelBox: true });
    await expect(button(page).locator(".site-fb-btn-label")).toBeVisible();
    await expect.poll(async () => (await button(page).boundingBox()).width).toBeLessThanOrEqual(24);
    const [b, n] = [await button(page).boundingBox(), await nav.boundingBox()];
    expect(b.y + b.height).toBeLessThanOrEqual(n.y);
    expect(b.height).toBeLessThanOrEqual(140); // 目安（根拠なし。縦書きの札が画面を縦に占めない）
  });
}
