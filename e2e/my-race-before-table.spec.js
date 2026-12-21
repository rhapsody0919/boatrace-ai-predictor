// /my のレースボード「展示」部品（旧 my-race-before.spec.js を表の差し替えに合わせて新しい名で置き直した）（myRace.before。中身は直前情報タブの展示の表。design.md §8 の5）。録画の日（2026-12-05、時計 18:15 JST）。
// 住之江 12R の直前情報は録画に無い（本番に繋がず足せない）ので、取りが録画にある戸田 1R で値を見る
import { test, expect } from "./fixtures.js";

async function open(page, raceId) {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto(`/my?race=${raceId}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("my-race-before")).toBeVisible({ timeout: 20000 });
}

test("終わった 戸田 1R は6艇の列で展示タイム・展示ST・チルト・部品交換の行を出す", async ({ page }) => {
  await open(page, "2026-12-05-02-01");
  const part = page.getByTestId("my-race-before");
  await expect(part.locator("thead th")).toHaveCount(7); // 見出しの空きの1つ＋6艇
  for (const label of ["展示タイム", "展示ST", "チルト", "部品交換"]) {
    await expect(part.locator(".drt-label-cell", { hasText: label })).toHaveCount(1);
  }
  // 体重・今節・展示と本番の合い方・展示進入の帯はこの部品に出さない（レース詳細・水面と進入の部品が持つ）
  for (const label of ["調整重量", "今節", "展示進入"]) await expect(part.locator(".drt-label-cell", { hasText: label })).toHaveCount(0);
});
