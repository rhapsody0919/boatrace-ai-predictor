// /my の「会場の進入コース別1着率」（T4a、spec §2・screens §5）。題は「◯◯の進入コース別1着率」、
// 会場ページの節と同じ表と期間の札、「詳しく →」はその会場のページの同じ節
import { test, expect } from "./fixtures.js";

test("会場の進入コース別1着率が会場ページと同じ表と期間の札で出る", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:my", JSON.stringify({ version: 1, scene: "my", items: [{ card: "venue.courseFirstRate", params: { venueCode: 12 } }] }));
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const part = page.locator(".my-part");
  await expect(part.locator(".my-part__title h2")).toHaveText("住之江の進入コース別1着率（直近1年）", { timeout: 20000 });
  await expect(part.locator("[data-testid='venue-course-table'] tbody tr")).toHaveCount(6);
  await expect(part.locator(".my-part__more")).toHaveAttribute("href", "/venue/12#venue-course-section");
  const myPeriod = await part.locator(".my-part-zero").textContent();
  // 「?」の頭の集計期間も会場ページの節と同じ（ファン評価 1周目: /my では期間がどこにも出ていなかった）
  await part.locator(".my-venue-course__period button").click();
  const myRange = (await page.locator(".term-hint__period").first().textContent()).trim();
  expect(myRange).toMatch(/^集計期間: \d{4}\/\d{2}\/\d{2}〜/);

  await page.goto("/venue/12", { waitUntil: "domcontentloaded" });
  await expect(page.locator("[data-testid='venue-course-period']")).toHaveText(myPeriod, { timeout: 30000 });
  await page.locator("[data-testid='venue-course-section'] h2 button").click();
  await expect(page.locator(".term-hint__period").first()).toHaveText(myRange);
});
