// /my マイボードの ⋯（T3a の2、docs/design/my-dashboard/ screens §3）。上へ・下へ・外す・外した後の元に戻す・
// 再読みで残る・別のタブで変わる・空の状態の「最初の並びに戻す」・壊れた／新しい版では ⋯ を出さない・⋯ は 44×44
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";
// 既定の6つ（オーナー 2026-12-02、spec §2）
const DEFAULT = ["締切が近いレース", "今日のイン崩れ注意度", "今日の SG・G1", "お気に入り選手の出走", "勝率の変化", "今日の開催"];
const DEFAULT_CARDS = ["my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.favoriteRuns", "my.formRanking", "my.venuesToday"];
const swap01 = (a) => [a[1], a[0], ...a.slice(2)];
const names = (page) => page.locator(".my-part__title h2").allTextContents();
const part = (page, name) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: name }) });
const menu = (page, name) => part(page, name).getByRole("button", { name: `${name}のメニュー` });
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);

async function open(page, saved = null) {
  await page.addInitScript(({ KEY, saved }) => {
    // 同じテストの再読みでは入れ直さない（保存が残るかを見るため）
    if (sessionStorage.getItem("my-e2e-ready")) return;
    sessionStorage.setItem("my-e2e-ready", "1");
    if (saved !== null) localStorage.setItem(KEY, saved);
    localStorage.setItem("boatai:cookie-consent", "rejected");
  }, { KEY, saved });
  await page.addInitScript(() => {
    window.myEvents = [];
    window.gtag = (...args) => window.myEvents.push(args);
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__title")).toHaveText("自分だけのダッシュボード", { timeout: 20000 });
}

test("⋯で外す→元に戻すで同じ位置・上へ下へ・再読みで残る", async ({ page }) => {
  await open(page);
  await menu(page, DEFAULT[1]).click();
  await page.getByRole("menuitem", { name: "マイボードから外す" }).click();
  expect(await names(page)).toEqual(DEFAULT.filter((_, i) => i !== 1));
  await expect(page.locator(".my-dashboard__banner")).toHaveCount(0); // 保存ができたので帯は消える
  await expect.poll(() => page.evaluate(() => window.myEvents.filter((e) => e[1] === "my_part_remove")))
    .toEqual([["event", "my_part_remove", { part_type: "my.todayInCaution", my_entry: "my_page" }]]);
  await page.getByRole("button", { name: "元に戻す" }).click();
  expect(await names(page)).toEqual(DEFAULT);

  await menu(page, DEFAULT[0]).click();
  await expect(page.getByRole("menuitem", { name: "上へ" })).toBeDisabled();
  await page.getByRole("menuitem", { name: "下へ" }).click();
  expect(await names(page)).toEqual(swap01(DEFAULT));
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-part__title h2").first()).toHaveText(DEFAULT[1]);
  expect((await stored(page)).items.map((it) => it.card)).toEqual(
    swap01(DEFAULT_CARDS));
});

test("⋯ は Escape と外を押すと閉じる", async ({ page }) => {
  await open(page);
  await menu(page, DEFAULT[0]).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await menu(page, DEFAULT[0]).click();
  await page.locator(".my-dashboard__title").click();
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("別のタブで外すと、開いているタブも替わる", async ({ page, context }) => {
  await open(page, JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.favoriteRuns" }, { card: "my.formRanking" }] }));
  const other = await context.newPage();
  await other.goto("/my", { waitUntil: "domcontentloaded" });
  await menu(other, "勝率の変化").click();
  await other.getByRole("menuitem", { name: "マイボードから外す" }).click();
  await expect.poll(() => names(page)).toEqual(["お気に入り選手の出走"]);
});

test("全部外した保存は空の状態。最初の並びに戻せる", async ({ page }) => {
  await open(page, JSON.stringify({ version: 1, scene: "my", items: [] }));
  await expect(page.locator(".my-dashboard__empty")).toContainText("マイボードが空");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "最初の並びに戻す" }).click();
  expect(await names(page)).toEqual(DEFAULT);
  expect((await stored(page)).items).toHaveLength(DEFAULT.length);
});

test("壊れた保存・新しい版では ⋯ を出さない", async ({ page }) => {
  await open(page, "{");
  await expect(page.locator(".my-part")).toHaveCount(DEFAULT.length);
  await expect(page.locator(".my-part__menu-btn")).toHaveCount(0);
});

test.describe("スマホの幅", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("⋯ は 44×44 で、開いた中が画面の右にはみ出さない", async ({ page }) => {
    await open(page);
    const btn = await menu(page, DEFAULT[0]).boundingBox();
    expect(btn.width).toBeGreaterThanOrEqual(44);
    expect(btn.height).toBeGreaterThanOrEqual(44);
    await menu(page, DEFAULT[0]).click();
    const box = await page.getByRole("menu").boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});
