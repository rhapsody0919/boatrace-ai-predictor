import { test, expect } from "./fixtures.js";

// 会場ページ「艇番で見ると」の決まり手の、少ない回数のぶれの注意は本文でなく見出しの「?」に入れる
// （plan.md §14、部品 V-50）。決まり手の行は venue-characteristics-details.spec.js と同じ形で差し替える
const VENUE = 2;
const techniqueRows = [
  { boat_number: 1, winning_technique: "逃げ", count_90days: 2, total_races: 2, percentage: 100 },
  { boat_number: 3, winning_technique: "まくり", count_90days: 1, total_races: 2, percentage: 50 },
].map((r) => ({ id: 1, venue_code: VENUE, last_updated: "2026-10-01", created_at: null, ...r }));

test("決まり手の節の本文に注意書きを置かず、見出しの「?」に入れる", async ({ page }) => {
  await page.route("**/api/outcome-distribution*", (route) =>
    route.fulfill({
      json: { venue_code: VENUE, venue_name: "戸田", total_races: 40, last_updated: "2026-10-01", data: { 1: [{ second_boat: 2, third_boat: 3, count: 20, probability: 50 }] } },
    }),
  );
  await page.route("**/rest/v1/winning_technique_stats*", (route) =>
    route.fulfill({ json: techniqueRows }),
  );
  await page.goto(`/venue/${VENUE}`, { waitUntil: "domcontentloaded" });
  const details = page.getByTestId("venue-details");
  await details.waitFor({ state: "attached", timeout: 30000 });
  await details.locator("summary").click();
  const heading = details.locator("h3", { hasText: "勝ったときの決まり手" });
  await expect(heading).toBeVisible();
  await expect(details).not.toContainText("ぶれやすい点に注意");
  await heading.locator("button").click();
  await expect(page.getByRole("note")).toContainText("ぶれやすく");
});
