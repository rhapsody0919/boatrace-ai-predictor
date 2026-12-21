// /my の「今日の会場の傾向」の並び（design.md §8 の9）。開催場の数を1・2・多数（12）に差し替えても、
// 横にはみ出さず、カードが部品の枠の中に収まり、3つの値の札と値が切れない。races・race_results・venues は偽の応答
import { test, expect, e2eTodayJST } from "../fixtures.js";

const KEY = "boatai-user:layout:my";
const pad = (n) => String(n).padStart(2, "0");

/** 開催場 count 個（番号 1..count）。各会場 12R で、先頭 6R が確定（4R は1号艇の1着、1R は万舟） */
function dayOf(count) {
  const today = e2eTodayJST();
  const races = [];
  const results = [];
  for (let v = 1; v <= count; v += 1) {
    for (let r = 1; r <= 12; r += 1) {
      const race_id = `${today}-${pad(v)}-${pad(r)}`;
      races.push({ race_id, venue_code: v });
      if (r <= 6) results.push({ race_id, rank1: r <= 4 ? 1 : 3, payout_trio: r === 6 ? 15600 : 1200, race_status: null });
    }
  }
  return { races, results };
}

for (const count of [1, 2, 12]) {
  test(`今日の会場の傾向: 開催場${count}つでも崩れない`, async ({ page }) => {
    const { races, results } = dayOf(count);
    await page.addInitScript(({ KEY }) => {
      localStorage.setItem("boatai:cookie-consent", "rejected");
      localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.venueTrendToday" }] }));
    }, { KEY });
    // 比べる値（venues の直近90日の1号艇の1着率）。件数ぶんの会場に、母数つきで返す
    const venues = Array.from({ length: count }, (_, i) => ({ code: i + 1, name: `v${i + 1}`, avg_first_win_rate: 0.5, avg_first_win_rate_race_count: 800 }));
    await page.route(/\/rest\/v1\/venues\?/, (route) => route.fulfill({ json: venues }));
    await page.route(/\/rest\/v1\/races\?/, (route) => route.fulfill({ json: races }));
    await page.route(/\/rest\/v1\/race_results\?/, (route) => route.fulfill({ json: results }));
    await page.goto("/my", { waitUntil: "domcontentloaded" });
    const rows = page.locator(".my-vtrend__row");
    await expect(rows).toHaveCount(count, { timeout: 20000 });

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "ページの横スクロール").toBeLessThanOrEqual(0);

    const partBox = await page.locator(".my-part", { has: page.locator(".my-vtrend") }).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right };
    });
    const boxes = await rows.evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, width: r.width };
    }));
    for (const b of boxes) {
      expect(b.right, "カードが部品の右にはみ出さない").toBeLessThanOrEqual(partBox.right + 1);
      expect(b.left, "カードが部品の左にはみ出さない").toBeGreaterThanOrEqual(partBox.left - 1);
      expect(b.width, "カードが細すぎない").toBeGreaterThanOrEqual(200);
    }
    // 札・値・件数が切れない（セルの中身が枠より広くならない）
    const clipped = await page.locator(".my-vtrend__cell").evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).length);
    expect(clipped, "切れたセルの数").toBe(0);
  });
}
