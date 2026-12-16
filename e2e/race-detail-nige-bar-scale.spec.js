// 逃げシミュレーションの棒の長さを、右の % と同じ 0〜100% の目盛りにする（棒が最大値で伸びて実際より大きく見えた、ファン評価 P2）
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-27-02-11";

test("逃げシミュレーションの棒の長さが右の%と同じ目盛りになる", async ({ page }) => {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  const rows = page.locator(".nsc-row");
  await expect(rows.first()).toBeVisible({ timeout: 30000 });
  const shares = await rows.evaluateAll((els) =>
    els.map((row) => {
      const track = row.querySelector(".nsc-track").getBoundingClientRect().width;
      const fill = row.querySelector(".nsc-fill").getBoundingClientRect().width;
      return {
        share: (fill / track) * 100,
        pct: parseFloat(row.querySelector(".nsc-rate").textContent),
      };
    }),
  );
  expect(shares.length).toBeGreaterThan(0);
  // 最小幅（2%）に切り上がる 0% 付近の行は除く
  for (const s of shares.filter((x) => x.pct >= 2)) expect(s.share).toBeCloseTo(s.pct, 0);
  // 1位の棒でも全幅にならない（合計100%を6行に分けるので）
  expect(Math.max(...shares.map((s) => s.share))).toBeLessThan(100);
});

test("広い画面でも棒の枠が360pxで止まる（隣のカードの棒と同じ）", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  const track = page.locator(".nsc-track").first();
  await expect(track).toBeVisible({ timeout: 30000 });
  expect((await track.boundingBox()).width).toBeLessThanOrEqual(361);
});
