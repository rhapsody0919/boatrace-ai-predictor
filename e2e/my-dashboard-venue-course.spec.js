// /my の「会場の進入コース別1着率」（T4a、spec §2・screens §5）。題は「◯◯の進入コース別1着率」、
// 会場ページの節と同じ表と期間の札、「詳しく →」はその会場のページ
import { test, expect } from "./fixtures.js";

test("会場の進入コース別1着率が会場ページと同じ表と期間の札で出る", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:my", JSON.stringify({ version: 1, scene: "my", items: [{ card: "venue.courseFirstRate", params: { venueCode: 12 } }] }));
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const part = page.locator(".my-part");
  await expect(part.locator(".my-part__title h2")).toHaveText("住之江の進入コース別1着率", { timeout: 20000 });
  await expect(part.locator("[data-testid='venue-course-table'] tbody tr")).toHaveCount(6);
  await expect(part.locator(".my-part__more")).toHaveAttribute("href", "/venue/12");
  const myPeriod = await part.locator(".my-part-zero").textContent();

  await page.goto("/venue/12", { waitUntil: "domcontentloaded" });
  await expect(page.locator("[data-testid='venue-course-period']")).toHaveText(myPeriod, { timeout: 30000 });
});
