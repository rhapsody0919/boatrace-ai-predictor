// ＋パネルの板の「いまのボードの並び」を ⠿ で並べ替える（マウス・タッチの長押し・キー）。動かしても決定までは保存に書かず、決定で1回だけ書く
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";
const CARDS = ["my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.favoriteRuns", "my.formRanking", "my.venuesToday"];
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k))?.items.map((it) => it.card) ?? null, KEY);
const sheet = (page) => page.getByRole("dialog");
const row = (page, card) => page.getByTestId("my-add-board").locator(`[data-key="${card}"]`);
const grip = (page, card) => row(page, card).getByRole("button", { name: "並びを動かす" });
const listed = (page) => page.getByTestId("my-add-board").locator("li").evaluateAll((els) => els.map((e) => e.dataset.key));

async function open(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    window.__writes = 0; // 保存の書き込み回数（決定で1回だけ）
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === "boatai-user:layout:my") window.__writes += 1; return set.call(this, k, v); };
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "＋ パネル", exact: true }).click();
  await expect(sheet(page)).toBeVisible({ timeout: 20000 });
}

const touch = (loc, type, x, y) =>
  loc.dispatchEvent(type, { pointerType: "touch", pointerId: 9, isPrimary: true, button: 0, clientX: x, clientY: y, bubbles: true });

for (const width of [375, 1440]) {
  test(`${width}px: マウスで ⠿ をつかんで下へ落とすと並びが替わり、決定で1回だけ保存する。PC でも ↑↓ ボタンは無い`, async ({ page }) => {
    await open(page, width);
    await expect(page.getByTestId("my-add-board").getByRole("button", { name: /上へ|下へ/ })).toHaveCount(0);
    const a = await grip(page, CARDS[0]).boundingBox();
    const b = await row(page, CARDS[2]).boundingBox();
    await page.mouse.move(a.x + 22, a.y + 22);
    await page.mouse.down();
    await page.mouse.move(b.x + 60, b.y + b.height / 2, { steps: 6 });
    await expect(row(page, CARDS[0])).toHaveClass(/my-add-sheet__board-row--lifted/); // 持ち上げ中
    await page.mouse.up();
    expect((await listed(page)).slice(0, 3)).toEqual([CARDS[1], CARDS[2], CARDS[0]]);
    expect(await stored(page)).toBeNull();
    expect(await page.evaluate(() => window.__writes)).toBe(0);
    await page.getByRole("button", { name: "決定" }).click();
    await expect(sheet(page)).toHaveCount(0);
    expect((await stored(page)).slice(0, 3)).toEqual([CARDS[1], CARDS[2], CARDS[0]]);
    expect(await page.evaluate(() => window.__writes)).toBe(1);
  });
}

test("375px: タッチは短く触れても掴まず案内を出し、長押しして動かすと並びが替わる", async ({ page }) => {
  await open(page, 375);
  const g = grip(page, CARDS[3]);
  const box = await g.boundingBox();
  await touch(g, "pointerdown", box.x + 22, box.y + 22);
  await touch(g, "pointerup", box.x + 22, box.y + 22);
  await expect(page.getByText("⠿ を長押しすると掴める")).toBeVisible();
  expect(await listed(page)).toEqual(CARDS);

  await touch(g, "pointerdown", box.x + 22, box.y + 22);
  await page.waitForTimeout(600); // 長押し 400ms
  await expect(row(page, CARDS[3])).toHaveClass(/my-add-sheet__board-row--lifted/);
  const to = await row(page, CARDS[0]).boundingBox();
  await touch(g, "pointermove", to.x + 60, to.y + 6);
  await touch(g, "pointerup", to.x + 60, to.y + 6);
  expect((await listed(page)).slice(0, 2)).toEqual([CARDS[3], CARDS[0]]);
  expect(await stored(page)).toBeNull();
});

test("キー: ⠿ で Space を押してつかみ、↓ で1つ下へ、Space で放す。↑↓ は ⠿ の説明に出る", async ({ page }) => {
  await open(page, 375);
  const g = grip(page, CARDS[0]);
  await expect(g).toHaveAccessibleDescription(/Space/);
  await g.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  expect((await listed(page)).slice(0, 2)).toEqual([CARDS[1], CARDS[0]]);
  await expect(grip(page, CARDS[0])).toBeFocused();
});

test("1440px: 置き場（pc）のあるボードで並べ替えて決定すると、新しい並びで左上から詰め直され、幅・高さは保たれる。置き場の無い物は並び順のまま", async ({ page }) => {
  const pc = (x, y, w, h) => ({ v: 1, x, y, w, h });
  const seeded = CARDS.map((card, i) => ({ card, pc: pc(i % 2 === 0 ? 0 : 6, Math.floor(i / 2) * 8, 6, 8) }));
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify({ version: 1, scene: "my", items: seeded })]);
  await open(page, 1440);
  const a = await grip(page, CARDS[0]).boundingBox();
  const b = await row(page, CARDS[1]).boundingBox();
  await page.mouse.move(a.x + 22, a.y + 22);
  await page.mouse.down();
  await page.mouse.move(b.x + 60, b.y + b.height - 6, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByText("ドラッグで動かした場所は消える")).toBeVisible(); // 決める前に分かる
  await page.getByRole("button", { name: "決定" }).click();
  await expect(sheet(page)).toHaveCount(0);
  const items = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).items, KEY);
  expect(items.slice(0, 3).map((it) => it.card)).toEqual([CARDS[1], CARDS[0], CARDS[2]]);
  expect(items.map((it) => [it.pc.x, it.pc.y, it.pc.w, it.pc.h])).toEqual([[0, 0, 6, 8], [6, 0, 6, 8], [0, 8, 6, 8], [6, 8, 6, 8], [0, 16, 6, 8], [6, 16, 6, 8]]);
  expect(await page.evaluate(() => window.__writes)).toBe(1);
});
