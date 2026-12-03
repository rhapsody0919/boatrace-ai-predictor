// /my マイボードの枠（T3a の1、docs/design/my-dashboard/ screens §1〜2・spec §6）。部品の中身はまだ仮の1行。
// 既定の並びと帯・年齢の断り・noindex・my_open が1回・読んだだけでは書かない・保存の順で描く・
// 壊れた／新しい版は既定で描いて上書きしない・空の状態
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";
// 既定の6つ（オーナー 2026-12-02、spec §2）
const DEFAULT = ["締切が近いレース", "今日のイン崩れ注意度", "今日の SG・G1", "お気に入り選手の出走", "勝率の変化", "今日の開催"];
const DEFAULT_CARDS = ["my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.favoriteRuns", "my.formRanking", "my.venuesToday"];
const names = (page) => page.locator(".my-part__title h2").allTextContents();
const raw = (page) => page.evaluate((k) => localStorage.getItem(k), KEY);

async function open(page, saved = null) {
  await page.addInitScript(({ KEY, saved }) => {
    if (saved !== null) localStorage.setItem(KEY, saved);
    localStorage.setItem("boatai:cookie-consent", "rejected");
    window.myEvents = [];
    window.gtag = (...args) => window.myEvents.push(args);
  }, { KEY, saved });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__title")).toHaveText("自分だけのダッシュボード", { timeout: 20000 });
}

test("既定の並びと帯・年齢の断り・noindex・my_open", async ({ page }) => {
  await open(page);
  expect(await names(page)).toEqual(DEFAULT);
  await expect(page.locator(".my-dashboard__banner")).toContainText("今は最初の並びのまま");
  await expect(page.locator(".my-dashboard__age")).toContainText("20歳以上");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page).toHaveTitle("マイボード | 龍神レーダー");
  await expect.poll(() => page.evaluate(() => window.myEvents.filter((e) => e[1] === "my_open")))
    .toEqual([["event", "my_open", { my_parts_count: "default", my_entry: "direct" }]]);
  expect(await raw(page)).toBeNull(); // 読んだだけでは書かない
});

test("保存の順で描き、帯は出さない。my_parts_count は数の幅", async ({ page }) => {
  await open(page, JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.formRanking" }, { card: "my.favoriteRuns" }] }));
  expect(await names(page)).toEqual(["勝率の変化", "お気に入り選手の出走"]);
  await expect(page.locator(".my-dashboard__banner")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.myEvents.filter((e) => e[1] === "my_open")))
    .toEqual([["event", "my_open", { my_parts_count: "1-2", my_entry: "direct" }]]);
});

test("壊れた保存は既定で描き、上書きしない", async ({ page }) => {
  await open(page, "{");
  expect(await names(page)).toEqual(DEFAULT);
  expect(await raw(page)).toBe("{");
});

test("新しい版の保存は既定で描き、帯で知らせる", async ({ page }) => {
  const newer = JSON.stringify({ version: 2, scene: "my", items: [] });
  await open(page, newer);
  expect(await names(page)).toEqual(DEFAULT);
  await expect(page.locator(".my-dashboard__banner")).toHaveText("新しい版で保存した並びは、ページを読み直すと出る");
  expect(await raw(page)).toBe(newer);
});

test("全部外した保存は空の状態（既定に戻さない）", async ({ page }) => {
  await open(page, JSON.stringify({ version: 1, scene: "my", items: [] }));
  await expect(page.locator(".my-dashboard__empty")).toContainText("マイボードが空");
  await expect(page.locator(".my-part")).toHaveCount(0);
});
