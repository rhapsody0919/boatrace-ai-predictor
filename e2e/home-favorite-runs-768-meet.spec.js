import { test, expect, e2eTodayJST } from "./fixtures.js";
import { RACER, routePredictions, setFavorites } from "./favorite-runs-fixture.js";

/**
 * 768〜1023px のお気に入り選手の出走で、成績（今節・出走数）が届いた後も「今節」が1行に収まり、1件が170px 未満のまま
 * であることの固定（2026-12-06）。
 *
 * 今節の欄が1列（6.5rem）だと「初日（成績なし）」が Linux の字幅で3行に折れ、CI で行が 182px になった。
 * 区画が最初の画面に入る（#4373）と成績が測る前に届くので、成績が届くのを待ってから測る。
 * 字幅の差に左右されないよう、今節の欄の幅が中身の1.5倍以上あることも見る（Linux の字幅は mac より約2割広い）。
 */

test.describe.configure({ timeout: 180_000 });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${e2eTodayJST()}T12:00:00+09:00`));
});

test("768px: 成績が届いた後も、今節は1行・1件は170px 未満", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await setFavorites(page, [RACER]);
  await routePredictions(page);
  await page.goto("/");
  const section = page.getByTestId("favorite-runs");
  await section.scrollIntoViewIfNeeded();
  const first = section.locator(".favorite-runs__row:visible").first();
  await expect(first.locator(".favorite-runs__stat")).toContainText("出走数", {
    timeout: 30000,
  });
  await expect(first.locator(".favorite-runs__meet")).toContainText("今節");

  const m = await first.evaluate((row) => {
    const meet = row.querySelector(".favorite-runs__meet");
    const range = document.createRange();
    range.selectNodeContents(meet);
    // 同じ行の札と値は上端が数px ずれるので、8px より離れた上端だけを別の行と数える
    const tops = [...range.getClientRects()].map((r) => r.top).sort((a, b) => a - b);
    const lines = tops.filter((t, i) => i === 0 || t - tops[i - 1] > 8).length;
    // 中身の幅（折らずに並べたときの幅）と欄の幅
    const natural = [...meet.children].reduce((sum, c) => sum + c.scrollWidth, 0);
    return {
      lines,
      natural,
      width: meet.getBoundingClientRect().width,
      height: row.getBoundingClientRect().height,
    };
  });
  expect(m.lines, "今節の欄の行の数").toBe(1);
  expect(m.width, "今節の欄の幅が中身の1.5倍以上（字幅の差で折れない）").toBeGreaterThanOrEqual(m.natural * 1.5);
  expect(m.height).toBeLessThan(170);
});
