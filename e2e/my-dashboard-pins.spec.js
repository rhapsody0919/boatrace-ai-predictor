// /my の「気になるレース」（race.pins、T5c の2、screens §5・plan §3）。保存の raceIds の今日のレースを締切の早い順に、
// 場名と R・締切・状態（展示前等）で出す。「HH:MM 時点」と「更新」（予測をその鍵だけ取り直す）
import { test, expect } from "./fixtures.js";
import { VENUE, raceIdOf, routePredictions } from "./favorite-runs-fixture.js";

const KEY = "boatai-user:layout:my";
const part = (page) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: "気になるレース" }) });

test("気になるレースを締切の早い順に出し、更新で取り直す", async ({ page }) => {
  const calls = await routePredictions(page);
  await page.addInitScript(({ KEY, ids }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items: [{ card: "race.pins", params: { raceIds: ids } }] }));
  }, { KEY, ids: [raceIdOf(VENUE, 3), raceIdOf(VENUE, 2)] });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const rows = part(page).locator(".my-pins__row");
  await expect(rows).toHaveCount(2, { timeout: 20000 });
  await expect(rows.nth(0)).toContainText("住之江 2R");
  await expect(rows.nth(0)).toContainText("締切 23:02");
  await expect(rows.nth(0)).toContainText("展示前");
  await expect(rows.nth(1)).toContainText("住之江 3R");
  await expect(part(page).locator(".my-pins__at")).toContainText(/\d{2}:\d{2} 時点/);
  const before = calls.length;
  await part(page).getByRole("button", { name: "更新" }).click();
  await expect.poll(() => calls.length).toBeGreaterThan(before);
  await expect(rows).toHaveCount(2);
});

test("今日の予測に無いレースだけなら0件の文", async ({ page }) => {
  await routePredictions(page);
  await page.addInitScript((KEY) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items: [{ card: "race.pins", params: { raceIds: ["2099-01-01-12-01"] } }] }));
  }, KEY);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(part(page).locator(".my-part-zero")).toHaveText("今日の気になるレースは無い", { timeout: 20000 });
});
