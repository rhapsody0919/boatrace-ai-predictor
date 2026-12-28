// /my のレースの札の「HH:MM 時点」と「更新」（R1b の2の3。当日の予測のキャッシュは60秒）と、375px で今日とレースのタブを
// 切り替えてもタブの行が跳ねないこと（「＋ パネル」をタブの行の右端に置く、screens §3）。録画の日は 2026-12-05、時計 18:15 JST
// 決定: 当日の締切前後で変わる値のブラウザのキャッシュは60秒（窓口の設計 2026-12-28、system-architect の審査を経た。オーナー 2026-12-28 の「オッズや直前情報などの更新されるデータの扱いを考慮する」「改善した方が良さそう」の範囲）
import { test, expect } from "./fixtures.js";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
});

test("今日のレースの札に時点と更新が出て、更新を押しても札が残る", async ({ page }) => {
  await page.goto("/my?race=2026-12-05-12-11", { waitUntil: "domcontentloaded" });
  const head = page.getByTestId("my-race-head");
  await expect(head.getByText(/^\d{2}:\d{2} 時点/)).toBeVisible({ timeout: 20000 });
  await head.getByRole("button", { name: "更新" }).click();
  await expect(page.getByTestId("my-race-head").getByText("住之江 11R")).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId("my-race-head").getByRole("button", { name: "更新" })).toBeVisible();
});

test("時点はキャッシュに入った時刻で、タブを替えて描き直しても描いた時刻にならない", async ({ page }) => {
  await page.goto("/my?race=2026-12-05-12-11", { waitUntil: "domcontentloaded" });
  const head = page.getByTestId("my-race-head");
  await expect(head.getByText("18:15 時点")).toBeVisible({ timeout: 20000 });
  // 50秒後（分は変わる、60秒の内）に今日のタブへ替えてレースのタブへ戻る（札は描き直すが、予測はメモリのキャッシュから出る。light は 500KB を超え
  // localStorage に入らないので、開き直しではキャッシュが消える）。札の時点は取った 18:15 のまま
  await page.clock.setFixedTime(new Date("2026-12-05T18:16:08+09:00"));
  await page.getByRole("tab", { name: "今日" }).click();
  await expect(page.getByTestId("my-race-head")).toHaveCount(0);
  await page.getByRole("tab", { name: "レース" }).click();
  await expect(page.getByTestId("my-race-head").getByText("住之江 11R")).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId("my-race-head").getByText("18:15 時点")).toBeVisible();
});

test("375px で今日とレースのタブを切り替えてもタブの行の位置が変わらない", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const tabs = page.getByRole("tablist");
  await expect(tabs.getByRole("button", { name: /パネル/ })).toBeVisible({ timeout: 20000 });
  const today = await tabs.boundingBox();
  await tabs.getByRole("tab", { name: "レース" }).click();
  await expect(page.getByTestId("my-race-guide")).toBeVisible();
  const race = await tabs.boundingBox();
  expect(Math.abs(race.y - today.y)).toBeLessThan(1);
});
