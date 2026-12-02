// /my マイボードの配置（screens §2）。〜767px は1列・768px から2列（2列ぶんの広い部品は無い）。
// 部品0（空の状態）・3（2列で奇数）・12（上限）のどれでも横にはみ出さず、題は1行に収まる（⠿ と ⋯ の大きさは足す PR で照らす）
import { test, expect } from "../fixtures.js";

const KEY = "boatai-user:layout:my";
const CARDS = ["my.upcomingDeadline", "my.todayInCaution", "my.favoriteRuns", "my.formRanking", "my.favoriteVenuesToday"];
const racer = (id) => ({ card: "racer.courseStats", params: { racerId: id } });
const SETS = {
  0: [],
  3: CARDS.slice(0, 3).map((card) => ({ card })),
  12: [...CARDS.map((card) => ({ card })), ...[4320, 4444, 3941, 4166, 5000, 4500, 4030].map(racer)],
};

for (const [count, items] of Object.entries(SETS)) {
  test(`マイボード: 部品${count}個で崩れない`, async ({ page }) => {
    await page.addInitScript(({ KEY, items }) => {
      localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items }));
    }, { KEY, items });
    await page.goto("/my", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".my-dashboard__title")).toBeVisible({ timeout: 20000 });
    const width = page.viewportSize().width;
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "ページの横スクロール").toBeLessThanOrEqual(0);

    if (items.length === 0) {
      await expect(page.locator(".my-dashboard__empty")).toBeVisible();
      return;
    }
    const parts = page.locator(".my-part");
    await expect(parts).toHaveCount(items.length);
    const boxes = await parts.evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: Math.round(r.left), right: r.right, top: Math.round(r.top) };
    }));
    const columns = new Set(boxes.map((b) => b.left)).size;
    expect(columns, "列の数").toBe(width >= 768 ? 2 : 1);
    for (const b of boxes) expect(b.right, "部品が右にはみ出さない").toBeLessThanOrEqual(width);

    const titles = await page.locator(".my-part__title h2").evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
    // 長い題（選手の進入コース別成績（公式））は375px で2行まで（目安・根拠なし）
    for (const lines of titles) expect(lines, "題の行数").toBeLessThanOrEqual(width < 768 ? 2.2 : 1.2);
  });
}
