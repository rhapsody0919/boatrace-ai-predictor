// /my の「気になるレース」の「HH:MM 時点」は予測をキャッシュに入れた（取った）時刻で、部品を開いた時刻ではない。
// 取得の失敗（fetchFailed の印）は「気になるレースは無い」にせず、失敗と取り直しを出す
// 決定: 当日の締切前後で変わる値のブラウザのキャッシュは60秒（窓口の設計 2026-12-28、system-architect の審査を経た。オーナー 2026-12-28 の「オッズや直前情報などの更新されるデータの扱いを考慮する」「改善した方が良さそう」の範囲）
import { test, expect, e2eTodayJST } from "./fixtures.js";
import { PREDICTIONS, VENUE, raceIdOf, routePredictions } from "./favorite-runs-fixture.js";

const KEY = "boatai-user:layout:my";
const part = (page) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: "気になるレース" }) });
const seed = (page) =>
  page.addInitScript(({ KEY, ids }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items: [{ card: "race.pins", params: { raceIds: ids } }] }));
  }, { KEY, ids: [raceIdOf(VENUE, 2)] });

test("時点はキャッシュに入れた時刻（前の分に取った物を開けば取った時の時刻）", async ({ page }) => {
  await routePredictions(page);
  await seed(page);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(part(page).locator(".my-pins__row")).toHaveCount(1, { timeout: 20000 });
  // 取った物を前の分の末に入れた形にして開き直す（録画の時計は 18:15:18 なので60秒の内で取り直さない。分は必ず変わる）
  const expected = await page.evaluate((cacheKey) => {
    const entry = JSON.parse(localStorage.getItem(cacheKey));
    entry.timestamp -= (entry.timestamp % 60000) + 1;
    localStorage.setItem(cacheKey, JSON.stringify(entry));
    return new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(entry.timestamp);
  }, `boatai:predictions-light-${e2eTodayJST()}`);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(part(page).locator(".my-pins__at")).toContainText(`${expected} 時点`, { timeout: 20000 });
  const box = await part(page).getByRole("button", { name: "更新" }).boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
});

test("予測の取得に失敗したら0件の文でなく失敗を出す", async ({ page }) => {
  await page.route(PREDICTIONS, (route) => route.fulfill({ status: 500, body: "" }));
  await seed(page);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(part(page).locator(".inline-fetch-error__retry")).toBeVisible({ timeout: 20000 });
  await expect(part(page).locator(".my-part-zero")).toHaveCount(0);
});
