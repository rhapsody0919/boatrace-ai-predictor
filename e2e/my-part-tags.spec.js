// /my の部品の題の横の札（入っている＋パネルの段の名前、オーナー 2026-12-23）。直前だけ色が違い、題が「今日の…」で始まる部品には札を出さない。
// 録画の日は 2026-12-05、時計 18:15 JST
import { test, expect } from "./fixtures.js";

const seed = (page, key, scene, cards) => page.addInitScript(([k, s, c]) => {
  localStorage.setItem("boatai:cookie-consent", "rejected");
  localStorage.setItem(k, JSON.stringify({ version: 1, scene: s, items: c.map((card) => ({ card })) }));
}, [key, scene, cards]);
const tagOf = (page, title) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: title }) }).locator(".my-part__kind");

test("レースボード: 札は＋パネルの段の名前（直前と直近は別、長い名前は縮める）で、直前だけ塗る", async ({ page }) => {
  await seed(page, "boatai-user:layout:myRace", "myRace", ["myRace.before", "myRace.recent10", "myRace.odds", "myRace.course.stats", "myRace.venue.tendency"]);
  await page.goto("/my?race=2026-12-05-12-11", { waitUntil: "domcontentloaded" });
  await expect(tagOf(page, "展示").first()).toHaveText("直前", { timeout: 30000 });
  await expect(tagOf(page, "展示").first()).toHaveClass(/my-part__kind--urgent/);
  await expect(tagOf(page, "直近10走の着順")).toHaveText("直近");
  await expect(tagOf(page, "直近10走の着順")).not.toHaveClass(/my-part__kind--urgent/);
  await expect(tagOf(page, "オッズ").first()).toHaveText("オッズ");
  await expect(tagOf(page, "想定コース").first()).toHaveText("想定コース");
  await expect(tagOf(page, "会場×枠番の傾向")).toHaveText("傾向");
});

test("今日のボード: 札は段の名前で、題が「今日の…」の部品には出さず、データ一覧の段は「今日」", async ({ page }) => {
  await seed(page, "boatai-user:layout:my", "my", ["my.upcomingDeadline", "my.todayInCaution", "my.digestNige"]);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(tagOf(page, "締切が近いレース")).toHaveText("今日", { timeout: 30000 });
  await expect(page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: "今日のイン崩れ注意度" }) })).toHaveCount(1);
  await expect(tagOf(page, "今日のイン崩れ注意度")).toHaveCount(0);
  await expect(page.locator(".my-part__kind").filter({ hasText: "データ一覧" })).toHaveCount(0);
  await expect(page.locator(".my-part").nth(2).locator(".my-part__kind")).toHaveText("今日");
});
