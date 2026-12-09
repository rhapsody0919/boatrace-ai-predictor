// レース詳細: 出走6艇の札（イン屋）が遅れて届いても、タブと中身が押し下げられない（GSC のモバイルの CLS 不良、2026-12-09）。
// 札は別の取得（get_racer_front_taking_counts）で後から届く。先に欄を描くと 375px で 88px → 最大 264px に伸び、
// 本番で 0.06〜0.14 の layout-shift を測った。直した後は、札が届くまで読み込みの画面を保ち、届いてからまとめて描く。
// 戸田5R（確定済み。race-entrants-inya-facts.spec.js と同じレース）。札は4艇に付け、応答を 300ms 遅らせる（待つ上限 1.5秒より十分短く）
import { test, expect } from "../fixtures.js";

const RACE = "/race/2026-09-22-02-05";
// CLS の「良」の上限 0.1 より小さい目安（根拠なし）。直す前は 375px で約 0.1 を越えた
const MAX_SHIFT = 0.02;

test("出走6艇の札が遅れて届いても、ページの layout-shift の合計が小さい", async ({ page }) => {
  await page.addInitScript(() => {
    window.__shift = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__shift += e.value;
        const d = (n) => (n && n.tagName ? `${n.tagName.toLowerCase()}.${String(n.className).split(" ")[0]}` : "?");
        (window.__src ??= []).push(`${Math.round(e.startTime)} ${e.value.toFixed(4)} ` + e.sources.map((x) => `${d(x.node)} ${Math.round(x.previousRect.y)}->${Math.round(x.currentRect.y)}`).join(" | "));
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.route("**/rest/v1/rpc/get_racer_front_taking_counts*", async (route) => {
    const ids = route.request().postDataJSON().p_racer_ids;
    await new Promise((r) => setTimeout(r, 300));
    return route.fulfill({
      json: ids.slice(0, 4).map((racer_id) => ({ racer_id, runs: 200, taken: 150 })),
    });
  });
  await page.goto(RACE, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("race-entrants-inya-facts-4")).toBeVisible({ timeout: 25000 });
  // 札が付いた後に描く物（タブの中身の続き）が落ち着くのを待つ
  await page.waitForTimeout(1500);
  const shift = await page.evaluate(() => window.__shift);
  console.log(`layout-shift の合計: ${shift.toFixed(4)}\n${(await page.evaluate(() => window.__src ?? [])).join("\n")}`);
  expect(shift).toBeLessThan(MAX_SHIFT);
});
