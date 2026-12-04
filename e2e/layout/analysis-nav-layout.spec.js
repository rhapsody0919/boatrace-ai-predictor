// 分析ツールの道具の選び方（オーナー 2026-11-30: 横スクロールで端が切れる UI は不可）。
// 1024px 以上は分類の段に20個を全部、横にはみ出さずに出す。1023px 以下は「今の道具」の札1行だけで、
// 押すと全20個の一覧を全画面に開き、選ぶと閉じて ?tab= が変わる
import { test, expect } from "../fixtures.js";

const PATH = "/winning-technique?tab=motor";

async function toolBoxes(page) {
  return page.locator(".analysis-tab-btn").evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, width: r.width, height: r.height };
    }),
  );
}

test("道具の選び方: 20個が横にはみ出さず、狭い幅は札から全画面の一覧を開く", async ({ page }) => {
  await page.goto(PATH, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".analysis-tab-btn")).toHaveCount(21);
  const width = page.viewportSize().width;
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "ページの横スクロール").toBeLessThanOrEqual(0);

  if (width >= 1024) {
    await expect(page.locator(".analysis-nav-current")).toBeHidden();
    const boxes = await toolBoxes(page);
    for (const b of boxes) {
      expect(b.width, "道具は全部見える").toBeGreaterThan(0);
      expect(b.left, "左の端が切れない").toBeGreaterThanOrEqual(0);
      expect(b.right, "右の端が切れない").toBeLessThanOrEqual(width);
    }
    const nav = await page.locator(".analysis-nav-panel").boundingBox();
    expect(nav.height, "段は本文を押し下げすぎない（目安・根拠なし）").toBeLessThan(320);
    return;
  }

  const toggle = page.locator(".analysis-nav-current");
  await expect(toggle).toBeVisible();
  await expect(toggle).toContainText("モーター調子");
  const bar = await page.locator(".analysis-tabs").boundingBox();
  expect(bar.y + bar.height, "札は1画面目の上").toBeLessThan(360);
  expect((await toolBoxes(page)).every((b) => b.width === 0), "閉じている間は一覧を出さない").toBe(true);

  await toggle.click();
  const dialog = page.getByRole("dialog", { name: "見るデータを選ぶ" });
  await expect(dialog).toBeVisible();
  await expect(page.locator(".analysis-tab-btn.active")).toBeFocused();
  for (const b of await toolBoxes(page)) {
    expect(b.height, "押せる高さ（44px、丸めの差を許す）").toBeGreaterThanOrEqual(43.5);
    expect(b.right, "一覧も横にはみ出さない").toBeLessThanOrEqual(width);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(toggle).toBeFocused();

  await toggle.click();
  await page.locator(".analysis-tab-btn", { hasText: "STのズレ" }).click();
  await expect(page).toHaveURL(/[?&]tab=st(&|$)/);
  await expect(dialog).toBeHidden();
  await expect(toggle).toContainText("STのズレ");
});
