import { test, expect } from "./fixtures.js";

// /races の最初の画面（昨日の全場の結果）。昨日に結果が無い日は結果のある直近の日に切り替わる。
// 日付は録画にある固定の過去日（2026-10-16）で、一覧（サマリー）をその日だけにして「結果のある直近の日」の側を確かめる
test.describe.configure({ timeout: 120000 });

test("/races: 結果のある直近の日の全場の結果と場のチップが最初に出て、h1・日付の一覧・断りは残る", async ({ page }) => {
  await page.route("**/api/race-history/summary**", (route) =>
    route.fulfill({
      json: { days: [{ date: "2026-10-16", totalRaces: 12, finishedRaces: 12, turnRaces: 12, turnHitRate: 50 }] },
    }),
  );
  await page.goto("/races", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".race-history-page h1")).toHaveText("📅 過去のレース結果");

  const section = page.locator("section.date-results");
  await expect(section.getByRole("heading", { name: "結果のある直近の日（10月16日）の全場のレース結果・配当" })).toBeVisible({
    timeout: 30000,
  });
  const venues = section.getByTestId("date-results-venue");
  const venueCount = await venues.count();
  expect(venueCount).toBeGreaterThan(0);

  // 場のチップは開催した場の数と同じで、押す先（#venue-コード）が一覧の中にある。「214 レース」は途中で折り返さない
  const chips = page.locator(".race-history-chip:not(.race-history-chip--alt)");
  await expect(chips).toHaveCount(venueCount);
  const href = await chips.first().getAttribute("href");
  expect(href).toMatch(/^#venue-\d+$/);
  await expect(section.locator(href)).toHaveCount(1);
  await expect(page.locator(".race-history-nowrap")).toHaveCSS("white-space", "nowrap");
  await expect(page.locator(".race-history-sub")).toContainText("結果のある直近の日 10月16日");

  await expect(page.locator(".race-history-chip--alt")).toHaveAttribute("href", "#dates");
  await expect(page.locator("#dates")).toContainText("日付から探す");
  await expect(page.locator(".race-history-note")).toContainText("投票は日本国内に住む20歳以上");
});
