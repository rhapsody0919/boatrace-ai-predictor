import { test, expect } from "./fixtures.js";
import { RACE_PATH, button } from "./site-feedback-helpers.js";

// レース詳細のスマホ幅では、ご意見の入口が右端の数字に一度も重ならない（「378.6」が「378」に見えた）。
// 丸い吹き出しの絵だけの浮くボタンは AI の入口と取り違えられたので置かず、ページ末尾の文字のボタンにする
test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

const inline = (page) => page.getByTestId("site-feedback-inline");

async function open(page, prefix = "") {
  await page.goto(`${prefix}${RACE_PATH}`);
  await expect(page.locator(".race-bottom-nav")).toBeVisible({ timeout: 25000 });
  await expect(page.locator(".race-tabs-btn").first()).toBeVisible({ timeout: 25000 });
}

// 本文の字のうち、末尾のボタンの箱と重なる物（固定の見出し・下部ナビの裏に入るのは除く）
const textUnderEntry = (page) =>
  page.evaluate(() => {
    const entry = document.querySelector(".site-fb-inline");
    const b = entry.getBoundingClientRect();
    const hits = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!node.textContent.trim() || el.closest(".site-fb, .app-header, .race-bottom-nav")) continue;
      if (!el.checkVisibility({ visibilityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects())
        if (r.width > 1 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)
          hits.push(node.textContent.trim().slice(0, 20));
    }
    return hits;
  });

test("どのタブのどの位置でも、浮くボタンは出ず、末尾のボタンは本文の字に重ならない", async ({ page }) => {
  test.setTimeout(150000);
  await open(page);
  const tabs = page.locator(".race-tabs-btn");
  const count = await tabs.count();
  expect(count).toBeGreaterThanOrEqual(8);
  for (let i = 0; i < count; i++) {
    await tabs.nth(i).click();
    const name = await tabs.nth(i).innerText();
    await page.waitForTimeout(500);
    let y = 0;
    for (let step = 0; step < 60; step++) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await expect(button(page), `${name} の ${y}px`).toBeHidden();
      expect(await textUnderEntry(page), `${name} の ${y}px`).toEqual([]);
      const end = await page.evaluate(() => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1);
      if (end) break;
      y += 400;
    }
    await expect(inline(page)).toBeVisible();
  }
});

for (const [prefix, label] of [["/en", "Send feedback"], ["/zh-TW", "傳送意見與需求"], ["/ko", "의견·요청 보내기"]]) {
  test(`${prefix}: 末尾のボタンは訳した文字で、横にはみ出さない`, async ({ page }) => {
    await open(page, prefix);
    await expect(inline(page)).toHaveText(label);
    await expect(inline(page)).toBeVisible();
    const box = await inline(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
  });
}
