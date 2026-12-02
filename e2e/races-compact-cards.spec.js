import { test, expect } from "./fixtures.js";

/**
 * /races の日付カード（G4 T-46）。注意度の側では展開予測の的中率を出さないので、
 * 日付とレース数の1段に詰め、幅ごとに同じ幅で並べる（PC 3枚・スマホ 1枚）。「詳細を見る」の段は外し、→ は右端。
 * 結果がそろっていない日の札は race-count--partial（完了した日と見分ける）。
 */
// 開くのは最新の月だけ。月の1〜3日は最新の月のカードが4枚未満なので（12/1・12/2 の録画の撮り直しが
// これで不採用になった）、閉じた月も開き、カードの最も多い月の並びで確かめる
const cardBoxes = async (page, n) => {
  await expect(page.locator(".dates-list--compact .date-card--compact").first()).toBeVisible({
    timeout: 30000,
  });
  const closed = page.locator(".month-header", { has: page.locator(".expand-icon", { hasText: "▶" }) });
  while ((await closed.count()) > 0) await closed.first().click();
  const lists = page.locator(".dates-list--compact");
  const sizes = await lists.evaluateAll((els) =>
    els.map((el) => el.querySelectorAll(".date-card--compact").length),
  );
  const cards = lists.nth(sizes.indexOf(Math.max(...sizes))).locator(".date-card--compact");
  return Promise.all(Array.from({ length: n }, (_, i) => cards.nth(i).boundingBox()));
};

test("/races: PC は同じ幅の3枚で並び、カードは1段", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/races");
  const [a, b, c, d] = await cardBoxes(page, 4);
  // 1行目の3枚は同じ高さの位置・同じ幅、4枚目は次の行
  expect(Math.abs(a.y - c.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(a.width - c.width)).toBeLessThanOrEqual(1);
  expect(d.y).toBeGreaterThan(a.y);
  // 1段（日付と札が同じ行）。「詳細を見る」の段は無い
  expect(a.height).toBeLessThan(80);
  await expect(page.locator(".date-card-footer")).toHaveCount(0);
  await expect(page.locator(".date-card-arrow").first()).toHaveAttribute("aria-hidden", "true");
});

test("/races: スマホは1枚ずつ、札がカードからはみ出さない", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/races");
  const [a, b] = await cardBoxes(page, 2);
  expect(b.y).toBeGreaterThan(a.y);
  const count = await page.locator(".date-card--compact .race-count").first().boundingBox();
  expect(count.x + count.width).toBeLessThanOrEqual(a.x + a.width);
  expect(a.height).toBeLessThan(80);
});
