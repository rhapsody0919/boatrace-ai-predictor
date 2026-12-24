// /my の「レース」のタブを開いてから会場を選ぶ（板の要素がレースを選んだ後に出る）と、PC の積む板で部品が重ならない。
// usePackRows が板の出た後にも測らないと、部品が grid-row: span 1 のまま重なる（#5520 の P1、本番で再現）
import { test, expect } from "../fixtures.js";

test("PC: /my のレースのタブで会場を選んだ後も、部品が重ならず行の数が書かれる", async ({ page }) => {
  test.skip(page.viewportSize().width < 1200, "PC（1200px 以上）の積む板の決まり");
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "レース" }).click();
  const venue = page.getByTestId("my-race-pick").locator("a.venue-grid-card", { hasText: "住之江" });
  await expect(venue).toBeVisible({ timeout: 20000 });
  await venue.click(); // 板はここで初めて出る
  const board = page.getByTestId("my-race-board");
  await expect(board).toHaveClass(/my-dashboard__parts--packed/, { timeout: 30000 });
  await expect(board.locator(".my-part").first()).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(1500); // 部品の中身が届いて高さが決まるのを待つ
  const spans = await board.locator(".my-part").evaluateAll((els) => els.map((el) => Number(el.style.getPropertyValue("--my-pack"))));
  expect(spans.length).toBeGreaterThanOrEqual(2);
  expect(spans.filter((n) => !(n >= 2)), "行の数（--my-pack）が書かれていない部品").toEqual([]);
  const rects = await board.locator(".my-part").evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }));
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    const overlap = a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
    expect(overlap, `部品 ${i} と ${j} が重なる`).toBe(false);
  }
});
