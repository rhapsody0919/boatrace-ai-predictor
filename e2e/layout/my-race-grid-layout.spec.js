// /my のレースボードの、好きな位置に置いた板（item の pc、ADR-0108 の追記 2026-12-17）の幅ごとの形。
// 1200px 以上は 12列×1段 40px の格子に置き場どおりに描き、部品は板の内に収まって重ならない。
// 1200px 未満（375・768・1024px）は置き場を使わず今の並び（スマホ・タブレットは別に覚える、オーナーの C）で、取っ手を出さない。どの幅も横にあふれない。
// 録画の日（2026-12-05）の住之江 11R。置き場は保存に直に入れる（上に直前情報とモーターの 6列ずつ、下に期別 4列と今節 8列。部品ごとの最小を満たす）
import { test, expect } from "../fixtures.js";

const KEY = "boatai-user:layout:myRace";
const pc = (x, y, w, h) => ({ v: 1, x, y, w, h });
const SAVED = JSON.stringify({
  version: 1,
  scene: "myRace",
  items: [
    { card: "myRace.before", pc: pc(0, 0, 6, 8) },
    { card: "myRace.period.winRate", pc: pc(0, 8, 4, 9) },
    { card: "myRace.meet.score", pc: pc(4, 8, 8, 7) },
    { card: "myRace.motor.top2Rate", pc: pc(6, 0, 6, 8) },
  ],
});

test("/my のレースボード: 置き場のある板は 1200px 以上で格子に収まり、狭い幅では今の並びで、どの幅も横にあふれない", async ({ page }) => {
  const width = page.viewportSize().width;
  await page.addInitScript(({ KEY, SAVED }) => {
    localStorage.setItem(KEY, SAVED);
    localStorage.setItem("boatai:cookie-consent", "rejected");
  }, { KEY, SAVED });
  await page.goto("/my?race=2026-12-05-12-11", { waitUntil: "domcontentloaded" });
  const board = page.getByTestId("my-race-board");
  await expect(board).toBeVisible({ timeout: 20000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "横のあふれ").toBeLessThanOrEqual(2);
  const parts = board.locator(":scope > .my-part");
  await expect(parts).toHaveCount(4);
  if (width < 1200) {
    await expect(board).not.toHaveClass(/my-dashboard__parts--grid/);
    await expect(page.getByTestId("my-part-resize")).toHaveCount(0);
    return;
  }
  await expect(board).toHaveClass(/my-dashboard__parts--grid/);
  const b = await board.boundingBox();
  const boxes = [];
  for (let i = 0; i < 4; i += 1) boxes.push(await parts.nth(i).boundingBox());
  for (const box of boxes) {
    expect(box.x).toBeGreaterThanOrEqual(b.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(b.x + b.width + 1);
  }
  for (let i = 0; i < 4; i += 1) {
    for (let j = i + 1; j < 4; j += 1) {
      const [p, q] = [boxes[i], boxes[j]];
      const apart = p.x + p.width <= q.x + 1 || q.x + q.width <= p.x + 1 || p.y + p.height <= q.y + 1 || q.y + q.height <= p.y + 1;
      expect(apart, `部品 ${i} と ${j} が重ならない`).toBe(true);
    }
  }
  // 画面の並び（Tab の順）は (y, x): 直前情報・モーター・期別・今節
  const names = await board.locator(".my-part__title h2").allTextContents();
  expect(names.map((n) => n.slice(0, 4))).toEqual(["直前情報", "モーター", "期別の勝", "今節の得"]);
});
