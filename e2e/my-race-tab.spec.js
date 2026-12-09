// /my の今日／レースのタブ（R1a の2、docs/design/my-dashboard/race-board.md §2〜§3・spec §6）。部品の中身はまだ仮の1行。
// タブの切り替え・?race= の無い時の案内・?race= で既定の4部品の枠・読めない ?race= は今日に戻して知らせる・
// my_open は今日のタブだけ、my_race_open はレースを開いた時に1回・読んだだけでは myRace の並びを書かない
import { test, expect } from "./fixtures.js";

const RACE_DEFAULT = ["直前情報（展示タイム・展示 ST・部品交換）", "期別の勝率（公式・算出期間）", "今節の得点率と準優の目安", "モーター2連率の推移（公式の累積）"];
const names = (page) => page.locator(".my-part__title h2").allTextContents();
const events = (page, name) => page.evaluate((n) => window.myEvents.filter((e) => e[1] === n), name);

async function open(page, search = "") {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    window.myEvents = [];
    window.gtag = (...args) => window.myEvents.push(args);
  });
  await page.goto(`/my${search}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__title")).toHaveText("自分だけのダッシュボード", { timeout: 20000 });
}

test("タブを押すとレースの案内に替わり、今日へ戻せる。my_open は1回だけ", async ({ page }) => {
  await open(page);
  const tabs = page.getByRole("tab");
  await expect(tabs).toHaveText(["今日", "レース"]);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "レース" }).click();
  await expect(page.getByTestId("my-race-guide")).toContainText("見るレースを選ぶ");
  expect(await names(page)).toEqual([]);
  await expect(page.locator(".my-dashboard__add-top")).toHaveCount(0);
  await page.getByRole("tab", { name: "今日" }).click();
  await expect(page.locator(".my-part__title h2").first()).toHaveText("締切が近いレース");
  await expect.poll(() => events(page, "my_open")).toHaveLength(1);
  expect(await events(page, "my_race_open")).toEqual([]);
});

test("?race= で開くとレースのタブに既定の4部品。my_race_open を送り、並びは書かない", async ({ page }) => {
  await open(page, "?race=2026-12-08-12-07");
  await expect(page.getByRole("tab", { name: "レース" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("my-race-board")).toHaveAttribute("data-race-id", "2026-12-08-12-07");
  expect(await names(page)).toEqual(RACE_DEFAULT);
  await expect.poll(() => events(page, "my_race_open"))
    .toEqual([["event", "my_race_open", { my_parts_count: "default", my_entry: "direct" }]]);
  expect(await events(page, "my_open")).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem("boatai-user:layout:myRace"))).toBeNull();
});

for (const bad of ["2026-02-31-12-07", "abc"]) {
  test(`読めない ?race=${bad} は URL から外して今日に戻し、知らせる`, async ({ page }) => {
    await open(page, `?race=${bad}`);
    await expect(page.getByRole("tab", { name: "今日" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("レースが読めないので、今日のボードに戻した")).toBeVisible();
    await expect(page).toHaveURL(/\/my$/);
  });
}
