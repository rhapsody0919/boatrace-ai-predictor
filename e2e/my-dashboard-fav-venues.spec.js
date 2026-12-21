// /my の「お気に入り会場の今日」（spec §2）。☆の会場ごとに、トップの「お気に入りの会場」と同じ行
// （開催中・次の R と締切／終了／開催なし・次は M/D〜）を題なしで出す。☆0 は☆の付け方の文。リンクは my_part_click。
// 行が会場ページへのリンクなので「詳しく →」は出さない
import { test, expect } from "./fixtures.js";
import { ensureOpenVenues, rewriteTodayRaces, setJstNoon, venueCodeOf } from "./today-races-rewrite.js";

const open = async (page, venues) => {
  await page.addInitScript((venues) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:my", JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.favoriteVenuesToday" }] }));
    localStorage.setItem("boatai-user:favorites:v1", JSON.stringify({ racers: [], venues }));
    window.myEvents = [];
    window.gtag = (...args) => window.myEvents.push(args);
  }, venues);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-part__title h2")).toHaveText("お気に入り会場の今日", { timeout: 20000 });
};

test("☆の会場ごとに今日の開催の行が出て、押すと my_part_click", async ({ page }) => {
  await open(page, [12, 2]);
  const chips = page.locator(".my-part .favorite-runs__chip");
  await expect(chips).toHaveCount(2, { timeout: 30000 });
  await expect(chips.nth(0)).toContainText("住之江");
  await expect(chips.nth(1)).toContainText("戸田");
  await expect(chips.nth(0).locator("small")).toHaveText(/開催中・次は|本日のレースは終了|今日は開催なし/);
  await expect(page.locator(".my-part .favorite-runs__venues-title")).toBeHidden();
  await expect(page.locator(".my-part__body")).not.toContainText("中身は次の版で出す");
  await expect(page.locator(".my-part__more")).toHaveCount(0);
  await chips.nth(0).click();
  await expect.poll(() => page.evaluate(() => window.myEvents.filter((e) => e[1] === "my_part_click")))
    .toEqual([["event", "my_part_click", { part_type: "my.favoriteVenuesToday" }]]);
});

test("☆の会場が0なら☆の付け方の文", async ({ page }) => {
  await open(page, []);
  await expect(page.locator(".my-part .my-part-zero")).toHaveText(/お気に入りの会場がまだ無い/);
});

test("☆の会場が全部休みの日は、0件の文の下に会場ごとの行も残す", async ({ page }) => {
  await open(page, [1]);
  await expect(page.locator(".my-part .my-part-zero")).toHaveText("お気に入り会場は今日開催なし", { timeout: 30000 });
  await expect(page.locator(".my-part .favorite-runs__chip")).toHaveCount(1);
  await expect(page.locator(".my-part .favorite-runs__chip")).toContainText("桐生");
});

// 全レース中止の☆の会場は「本日は中止・順延」（トップと同じ判定。中止は cancellationStatus で決め、結果と時刻からは推さない）
test("全レース中止の☆の会場は「本日は中止・順延」で、「終了」と取り違えない", async ({ page }) => {
  const info = {};
  await setJstNoon(page);
  await rewriteTodayRaces(page, (venues) => {
    const [first] = ensureOpenVenues(venues, 1);
    for (const r of first.races) Object.assign(r, { cancellationStatus: "confirmed", result: null });
    info.code = venueCodeOf(first);
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect.poll(() => info.code, { timeout: 30000 }).toBeTruthy();
  await open(page, [info.code]);
  const chip = page.locator(".my-part .favorite-runs__chip");
  await expect(chip).toHaveCount(1, { timeout: 30000 });
  await expect(chip.locator("small")).toHaveText("本日は中止・順延");
});
