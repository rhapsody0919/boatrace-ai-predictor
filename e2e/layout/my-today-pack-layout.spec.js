// /my 今日のボードの PC 表示（オーナー 2026-12-23「部品ごとに中身の高さで積む形（案A）にしてよい」）。
// 保存の無い板で、(1) 部品は隣の背の高い部品に合わせて伸びない、(2) 部品が板の中に収まり重ならない、(3) 横にあふれない。
// レースボードの同じ決まりは my-race-pc-layout.spec.js
import { test, expect } from "../fixtures.js";

test("/my の今日のボード: PC で部品が中身の高さで積まれ、重ならない", async ({ page }) => {
  const width = page.viewportSize().width;
  test.skip(width < 1200, "PC（1200px 以上）の決まり");
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const board = page.getByTestId("my-today-board");
  await expect(board.locator(".my-part").first()).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(1500);
  await expect(board).toHaveClass(/my-dashboard__parts--packed/);

  const boxes = await board.locator(".my-part").evaluateAll((els) => els.map((el) => {
    const cs = getComputedStyle(el);
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    const content = [...el.children].reduce((sum, c) => sum + c.getBoundingClientRect().height, 0);
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height, content: content + pad };
  }));
  expect(boxes.length).toBeGreaterThanOrEqual(2);
  // (1) 中身より高く伸びない
  expect(boxes.filter((b) => b.h > b.content + 2), "中身より高く伸びた部品").toEqual([]);
  // (2) 重ならない（2枠の矩形が交わらない。1px の丸めは許す）
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    const overlap = a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
    expect(overlap, `部品 ${i} と ${j} が重なる`).toBe(false);
  }
  // (3) 横にあふれない
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw, "横にあふれた幅").toBeLessThanOrEqual(cw);
});
