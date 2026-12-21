import { test, expect } from "./fixtures.js";

// /accuracy（イン崩れ注意度の成績）から /ai-prediction への入口（spec §7）。ja だけで、押すと ai_page_entry_click が link_source=accuracy で1回送られる
test.describe("AI予想の仕組みと成績への入口（/accuracy）", () => {
  test("ja: リンクを押すと /ai-prediction へ移り、link_source=accuracy が送られる", async ({ page }) => {
    await page.addInitScript(() => {
      window.__events = [];
      window.gtag = (...args) => window.__events.push(args);
    });
    await page.goto("/accuracy");
    const link = page.locator(".ai-prediction-entry").getByRole("link", { name: "AI予想の仕組みと成績" });
    await expect(link).toBeVisible({ timeout: 30000 });
    await link.click();
    await expect(page).toHaveURL(/\/ai-prediction$/);
    const events = await page.evaluate(() =>
      window.__events.filter((e) => e[0] === "event" && e[1] === "ai_page_entry_click").map((e) => e[2]),
    );
    expect(events).toEqual([{ link_source: "accuracy" }]);
  });
});
