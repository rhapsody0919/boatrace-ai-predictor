// /my マイボードの並べ替え（T3a の2、docs/design/my-dashboard/ screens §3）。PC は ⠿ をつかんで落とす・
// スマホは ⠿ の長押しで掴む（すぐ離すと案内だけ・長押しの間に動かすと掴まない）・キーボードは Space と矢印・
// 壊れた保存では ⠿ を出さない・⠿ は 44×44
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";
// 既定の6つ（オーナー 2026-12-02、spec §2）
const DEFAULT = ["締切が近いレース", "今日のイン崩れ注意度", "今日の SG・G1", "お気に入り選手の出走", "勝率の変化", "今日の開催"];
const DEFAULT_CARDS = ["my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.favoriteRuns", "my.formRanking", "my.venuesToday"];
const swap01 = (a) => [a[1], a[0], ...a.slice(2)];
const names = (page) => page.locator(".my-part__title h2").allTextContents();
const part = (page, name) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: name }) });
const grip = (page, name) => part(page, name).locator(".my-part__grip");

async function open(page, saved = null) {
  await page.addInitScript(({ KEY, saved }) => {
    if (saved !== null) localStorage.setItem(KEY, saved);
    localStorage.setItem("boatai:cookie-consent", "rejected");
  }, { KEY, saved });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__title")).toHaveText("自分だけのダッシュボード", { timeout: 20000 });
}

// 1200px 以上の PC は格子の ⠿（e2e/my-today-grid.spec.js）。ここは格子の手前の幅（並びの順だけの動き）を確かめる
test("PC: ⠿ をつかんで落とすと並びが替わり、保存される", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 1000 });
  await open(page);
  const from = await grip(page, DEFAULT[0]).boundingBox();
  await page.mouse.move(from.x + 22, from.y + 22);
  await page.mouse.down();
  // 掴むと全部の部品が題の1行に畳まれるので、落とす先は掴んだ後に測る
  await expect(page.locator(".my-dashboard--dragging")).toHaveCount(1);
  const to = await part(page, DEFAULT[2]).locator(".my-part__title h2").boundingBox();
  await page.mouse.move(to.x + 10, to.y + 5, { steps: 8 });
  await page.mouse.up();
  // 落とした後に掴んだ状態が解け、保存に並びが入る（見かけの並びだけ替わって保存されない不具合を落とす）
  await expect(page.locator(".my-dashboard--dragging")).toHaveCount(0);
  expect(await names(page)).toEqual([DEFAULT[1], DEFAULT[2], DEFAULT[0], ...DEFAULT.slice(3)]);
  await expect.poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k))?.items.map((it) => it.card), KEY))
    .toEqual([DEFAULT_CARDS[1], DEFAULT_CARDS[2], DEFAULT_CARDS[0], ...DEFAULT_CARDS.slice(3)]);
});

test("キーボード: ⠿ で Space を押して掴み、矢印で動かす", async ({ page }) => {
  await open(page);
  await grip(page, DEFAULT[1]).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowUp");
  expect(await names(page)).toEqual(swap01(DEFAULT));
  await expect(grip(page, DEFAULT[1])).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  expect(await names(page)).toEqual([DEFAULT[0], DEFAULT[2], DEFAULT[1], ...DEFAULT.slice(3)]);
});

test("壊れた保存では ⠿ を出さない", async ({ page }) => {
  await open(page, "{");
  await expect(page.locator(".my-part")).toHaveCount(DEFAULT.length);
  await expect(page.locator(".my-part__grip")).toHaveCount(0);
});

test.describe("スマホの幅", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  // タッチは押した要素に捕まるので、⠿ へ pointer の事象を送り、位置で落とす先を決める
  const touch = (loc, type, x, y) =>
    loc.dispatchEvent(type, { pointerType: "touch", pointerId: 7, isPrimary: true, button: 0, clientX: x, clientY: y, bubbles: true });

  test("⠿ を長押ししてから動かすと並びが替わる。すぐ離すと案内だけ。⠿ は 44×44", async ({ page }) => {
    await open(page);
    const g = grip(page, DEFAULT[3]);
    const box = await g.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await touch(g, "pointerdown", box.x + 22, box.y + 22);
    await touch(g, "pointerup", box.x + 22, box.y + 22);
    await expect(page.getByText("⠿ を長押しすると掴める")).toBeVisible();
    expect(await names(page)).toEqual(DEFAULT);

    await touch(g, "pointerdown", box.x + 22, box.y + 22);
    await page.waitForTimeout(600);
    await expect(part(page, DEFAULT[3])).toHaveClass(/my-part--lifted/);
    const to = await part(page, DEFAULT[0]).locator(".my-part__title h2").boundingBox();
    await touch(g, "pointermove", to.x + 10, to.y + 5);
    await touch(g, "pointerup", to.x + 10, to.y + 5);
    await expect(page.locator(".my-dashboard--dragging")).toHaveCount(0);
    expect(await names(page)).toEqual([DEFAULT[3], ...DEFAULT.slice(0, 3), ...DEFAULT.slice(4)]);
    await expect.poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k))?.items[0].card, KEY)).toBe(DEFAULT_CARDS[3]);
  });

  test("長押しの間に動かす（スクロール）と掴まない", async ({ page }) => {
    await open(page);
    const g = grip(page, DEFAULT[3]);
    const box = await g.boundingBox();
    await touch(g, "pointerdown", box.x + 22, box.y + 22);
    await touch(g, "pointermove", box.x + 22, box.y - 40);
    await page.waitForTimeout(600);
    await expect(part(page, DEFAULT[3])).not.toHaveClass(/my-part--lifted/);
    await touch(g, "pointerup", box.x + 22, box.y - 40);
    expect(await names(page)).toEqual(DEFAULT);
  });
});
