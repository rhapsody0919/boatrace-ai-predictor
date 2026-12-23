// ＋パネルの板の上の「いまのボードの並び」（design.md §3）。↑↓ と ✕ は下書きで、「決定」で1回だけ保存し、「元に戻す」で決定の前に戻る。
// やめる・閉じるでは保存に書かない（変えたまま閉じるときは確かめる）。375px（↑↓ が出る幅）で確かめる
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";
const DEFAULT_CARDS = ["my.upcomingDeadline", "my.todayInCaution", "my.gradeRacesToday", "my.favoriteRuns", "my.formRanking", "my.venuesToday"];
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k))?.items.map((it) => it.card) ?? null, KEY);
const sheet = (page) => page.getByRole("dialog");
const row = (page, card) => page.getByTestId("my-add-board").locator(`[data-key="${card}"]`);

async function dragRow(page, from, to) {
  const a = await row(page, from).getByRole("button", { name: "並びを動かす" }).boundingBox();
  const b = await row(page, to).boundingBox();
  await page.mouse.move(a.x + 22, a.y + 22);
  await page.mouse.down();
  await page.mouse.move(b.x + 60, b.y + b.height - 6, { steps: 6 });
  await page.mouse.up();
}

async function open(page) {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "＋ パネル", exact: true }).click();
  await expect(sheet(page)).toBeVisible({ timeout: 20000 });
}

test("⠿ のドラッグと ✕ は決定まで保存に書かず、決定で1回書いて、元に戻すで決定の前に戻る", async ({ page }) => {
  await open(page);
  await dragRow(page, DEFAULT_CARDS[0], DEFAULT_CARDS[1]); // ↑↓ の代わりに ⠿ をマウスで1つ下へ
  await row(page, DEFAULT_CARDS[5]).getByRole("button", { name: "外す" }).click();
  await expect(page.getByText("外す 1・並べ替え")).toBeVisible();
  expect(await stored(page)).toBeNull(); // 決定までは書かない
  await page.getByRole("button", { name: "決定" }).click();
  await expect(sheet(page)).toHaveCount(0);
  const after = await stored(page);
  expect(after).toEqual([DEFAULT_CARDS[1], DEFAULT_CARDS[0], ...DEFAULT_CARDS.slice(2, 5)]);
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect.poll(() => stored(page)).toBeNull(); // 決定の前は保存が無い（既定の並び）。元に戻すはその状態に戻す
  await expect(page.locator(".my-part__title h2").first()).toHaveText("締切が近いレース");
});

test("やめるで下書きを捨てる。変えたまま閉じるときは確かめ、断れば板は開いたまま", async ({ page }) => {
  await open(page);
  await row(page, DEFAULT_CARDS[1]).getByRole("button", { name: "外す" }).click();
  await page.getByRole("button", { name: "やめる" }).click();
  await expect(page.getByText("外す 1")).toHaveCount(0);
  await row(page, DEFAULT_CARDS[1]).getByRole("button", { name: "外す" }).click();
  let asked = 0;
  page.on("dialog", (d) => { asked += 1; d.dismiss(); });
  await page.getByRole("button", { name: "閉じる" }).click();
  await expect(sheet(page)).toBeVisible();
  expect(asked).toBe(1);
  expect(await stored(page)).toBeNull();
});

test("下書きがある間に部品を選んでも板は閉じず、下書きは残り、決定で足しと外しが1回に保存される", async ({ page }) => {
  await open(page);
  await row(page, DEFAULT_CARDS[1]).getByRole("button", { name: "外す" }).click();
  await sheet(page).locator('[data-card="my.venueTrendToday"]').click();
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByText("外す 1")).toBeVisible();
  await expect(page.getByRole("group").filter({ hasText: "足す 1" })).toBeVisible(); // 足す予定は決定まで並びに出ない
  await page.getByRole("button", { name: "決定" }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(await stored(page)).toEqual([DEFAULT_CARDS[0], ...DEFAULT_CARDS.slice(2), "my.venueTrendToday"]);
});
