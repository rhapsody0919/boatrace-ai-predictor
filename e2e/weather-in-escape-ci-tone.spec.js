import { test, expect } from "./fixtures.js";

/**
 * 風とイン逃げ率の差の色は、偶然の幅を超えた所だけ（G4 T-10、plan.md §14）。
 *   - 全会場まとめ: 差の97.5%の幅（ci）が 0 をまたがない区分だけ赤・緑。またぐ区分（向かい風 −0.1pt）は色なし
 *   - 会場別の行・強風のランキング: 幅を持たないので色を付けない（桐生の向かい風 −12.4pt も色なし）
 *   - 注に色の意味と、色の付いた区分の幅を書く
 * 値は静的な JSON（public/data/weather-in-escape.json）の固定値。
 */
test("風とイン逃げ率: 色は全会場の行で幅が0をまたがない区分だけ", async ({ page }) => {
  await page.goto("/winning-technique?tab=weather&venue_code=1", {
    waitUntil: "domcontentloaded",
  });
  const tab = page.getByTestId("weather-in-escape");
  await tab.waitFor({ timeout: 30000 });

  const pooled = tab.locator(".wie-card").first().locator(".wie-row");
  // 向かい風・強（幅 −4.0〜−3.1）は赤、向かい風（−0.5〜+0.4）は色なし、弱い・横風（+1.9〜+2.3）は緑
  await expect(pooled.nth(0).locator(".wie-row__value small").first()).toHaveClass("is-down");
  await expect(pooled.nth(1).locator(".wie-row__value small").first()).not.toHaveClass(/is-/);
  await expect(pooled.nth(2).locator(".wie-row__value small").first()).toHaveClass("is-up");

  // 会場別（桐生の向かい風 −12.4pt）とランキングには色を付けない
  const venueRow = page.getByTestId("wie-venue-rows").locator(".wie-row").nth(1);
  await expect(venueRow).toContainText("−12.4pt");
  await expect(venueRow.locator(".is-down, .is-up")).toHaveCount(0);
  await expect(page.getByTestId("wie-ranking").locator(".is-down, .is-up")).toHaveCount(0);

  await expect(tab.locator(".wie-note").filter({ hasText: "0をまたがない区分だけ" })).toContainText(
    "弱い・横風 +1.9〜+2.3pt",
  );
});
