// /my のレースボードの頭の「節の行」（節の名前・何日目・このレースの種別）。録画の日（2026-12-05）の住之江は
// 「BTSりんくう開設14周年記念競走」の最終日で、12R は優勝戦。一般戦（グレード無し）にはグレードの札を出さない。
// 日目は同じ会場の他のレースの値で補うので、1R でも同じ日目が出る
import { test, expect } from "./fixtures.js";

const series = (page) => page.getByTestId("my-race-series");

async function open(page, raceId) {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto(`/my?race=${raceId}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("my-race-head")).toBeVisible({ timeout: 30000 });
}

test("優勝戦のレースは、節の名前と「最終日 · 優勝戦」を頭に出す", async ({ page }) => {
  await open(page, "2026-12-05-12-12");
  await expect(series(page)).toContainText("BTSりんくう開設14周年記念競走");
  await expect(page.getByTestId("my-race-series-day")).toHaveText("最終日 · 優勝戦");
  await expect(page.locator(".my-race-head__grade")).toHaveCount(0);
});

test("同じ日の 1R にも同じ日目が出る（会場の他のレースで補う）", async ({ page }) => {
  await open(page, "2026-12-05-12-01");
  await expect(page.getByTestId("my-race-series-day")).toContainText("最終日");
  await expect(series(page)).toContainText("BTSりんくう開設14周年記念競走");
});
