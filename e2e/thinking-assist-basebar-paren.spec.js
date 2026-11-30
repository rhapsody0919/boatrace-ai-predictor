import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

/**
 * 思考アシストの基準つきの棒（BaseBar）は「15%（全国 17%）」の形で、高め・低め・差ははっきりしないの札と
 * ぶれ幅の帯を出さない（2026-11-29 オーナー決定、色なし。B の「63%（全国55%）」と同じ形）。
 * 例のレースは thinking-assist-fixture.js の固定データ（2026-10-06 徳山10R）
 */

const URL_ = `/race/${THINKING_ASSIST_RACE}/assist`;

test.describe("基準つきの棒は値と括弧の全国（2026-11-29）", () => {
  test.beforeEach(async ({ page }) => {
    await routeThinkingAssistV16(page);
  });

  test("買い目の「万舟の割合」: 札と帯が無く、各棒に（全国 n%）", async ({
    page,
  }) => {
    await page.goto(URL_);
    await page
      .getByRole("tablist", { name: "見方" })
      .getByRole("tab", { name: "買い目", exact: true })
      .click({ timeout: 20000 });
    const bars = page.locator(".ta-bar");
    await expect(bars.first()).toBeVisible({ timeout: 20000 });
    const labels = page.locator(".ta-bar .ta-bar-label", {
      hasText: /（全国 \d+%）/,
    });
    expect(await labels.count()).toBeGreaterThan(0);
    for (const label of await labels.all()) {
      await expect(label).toContainText(/\d+%\s*（全国 \d+%）/);
      await expect(label).not.toContainText(/高め|低め|差ははっきりしない/);
    }
    await expect(page.locator(".ta-bar-ci")).toHaveCount(0);
  });
});
