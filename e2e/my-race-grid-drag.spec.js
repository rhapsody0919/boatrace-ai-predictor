// /my のレースボードを PC（1440px）で好きな位置に置く（オーナー 2026-12-17「Datadog と同じ」、ADR-0108 の追記）。
// ⠿ を掴んで動かすと、ほかの部品は押されて上へ詰まり、離すと全部の置き場（item の pc）が保存に残る。右下の取っ手で幅を変える。
// 6px 未満の動き・Esc では何も書かない。768px では置き場を使わず今の並び。録画の日は 2026-12-05
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:myRace";
const RACE = "/my?race=2026-12-05-12-11";
const DEFAULT = ["展示", "期別の勝率（公式・算出期間）", "今節の得点率と準優の目安", "モーター2連率の推移（公式の累積）"];
const board = (page) => page.getByTestId("my-race-board");
const names = (page) => board(page).locator(".my-part__title h2").allTextContents();
const part = (page, name) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: name }) });
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const pcOf = async (page, card) => (await stored(page))?.items.find((it) => it.card === card)?.pc;

async function open(page, width = 1440) {
  // 高さ 1000px だと4つ目の部品の取っ手が画面の外に出ることがあり（字の高さで前後する）、押しても何にも当たらない
  await page.setViewportSize({ width, height: 1400 });
  await page.addInitScript(() => { localStorage.setItem("boatai:cookie-consent", "rejected"); localStorage.setItem("boatai-user:my-save-notice-dismissed", "1"); }); // 初回の保存の案内は閉じた状態から始める（案内が板を押し下げる）
  await page.goto(RACE, { waitUntil: "domcontentloaded" });
  await expect(board(page)).toBeVisible({ timeout: 20000 });
  // 読み込みが終わるまで待つ。部品が伸びると、測った後の取っ手の座標がずれて掴み損ねる（my-race-grid-keep と同じ）
  await expect(part(page, DEFAULT[0]).locator(".drt-table")).toBeVisible({ timeout: 30000 });
  await expect(board(page).locator("[aria-busy='true']")).toHaveCount(0, { timeout: 30000 });
}

/** el の中心を押し、dx・dy だけ動かして離す（Esc を挟むなら離す前に押す） */
async function dragBy(page, el, dx, dy, { esc = false } = {}) {
  const b = await el.boundingBox();
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  if (esc) await page.keyboard.press("Escape");
  await page.mouse.up();
}
const grip = (page, name) => page.getByRole("button", { name: `${name}を動かす` });

test("⠿ で右下の部品を左上へ動かすと、ほかの部品は下へ押され、全部の置き場が保存に残る", async ({ page }) => {
  await open(page);
  expect(await names(page)).toEqual(DEFAULT);
  const step = (await board(page).boundingBox()).width / 2; // 6列（1/2）
  const top = (await part(page, DEFAULT[0]).boundingBox()).y;
  const from = await grip(page, DEFAULT[3]).boundingBox();
  await dragBy(page, grip(page, DEFAULT[3]), -step, top - from.y - 4);
  await expect(board(page)).toHaveClass(/my-dashboard__parts--grid/);
  expect(await pcOf(page, "myRace.motor.top2Rate")).toMatchObject({ v: 1, x: 0, y: 0, w: 6 });
  const items = (await stored(page)).items;
  expect(items.every((it) => it.pc?.v === 1)).toBe(true); // 押された部品も置き場を持つ
  expect((await names(page))[0]).toBe(DEFAULT[3]); // 画面の並び（Tab の順）は (y, x) の順
  const moved = await part(page, DEFAULT[3]).boundingBox();
  expect(Math.abs(moved.x - (await board(page).boundingBox()).x)).toBeLessThan(2);
  expect(Math.abs(moved.y - top)).toBeLessThan(2);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(board(page)).toBeVisible({ timeout: 20000 });
  expect((await names(page))[0]).toBe(DEFAULT[3]); // 再読みで残る
});

test("右下の取っ手を右へ引くと、部品の最大（直前情報は 8列）で止まり、置き場の w が残る。格子では「大きさ」のメニューを出さない", async ({ page }) => {
  await open(page);
  const width = (await board(page).boundingBox()).width;
  await dragBy(page, part(page, DEFAULT[0]).getByTestId("my-part-resize"), width / 2, 0);
  expect(await pcOf(page, "myRace.before")).toMatchObject({ x: 0, w: 8 }); // 4列の表は全幅にしても右が空くだけ（ファン評価）
  expect(Math.abs((await part(page, DEFAULT[0]).boundingBox()).width - ((width + 12) * 8 / 12 - 12))).toBeLessThan(2);
  await part(page, DEFAULT[0]).getByRole("button", { name: `${DEFAULT[0]}のメニュー` }).click();
  await expect(page.getByRole("menuitem", { name: "大きさ" })).toHaveCount(0);
});

test("6px 未満の動きと、Esc で取り消したドラッグは何も書かない", async ({ page }) => {
  await open(page);
  await dragBy(page, grip(page, DEFAULT[1]), 4, 0);
  await dragBy(page, grip(page, DEFAULT[1]), 0, 400, { esc: true });
  expect(await stored(page)).toBeNull();
  await expect(board(page)).not.toHaveClass(/my-dashboard__parts--grid/);
  expect(await names(page)).toEqual(DEFAULT);
});

test("格子では ⋯ の「下へ」が (y, x) の順の次の部品と入れ替わる。768px では置き場を使わず保存の並び", async ({ page }) => {
  await open(page);
  const step = (await board(page).boundingBox()).width / 2;
  await dragBy(page, grip(page, DEFAULT[1]), -step, 0); // 右上を左上へ。直前情報は右へ押されず下へ
  const order = await names(page);
  expect(order[0]).toBe(DEFAULT[1]);
  await part(page, order[0]).getByRole("button", { name: `${order[0]}のメニュー` }).click();
  await page.getByRole("menuitem", { name: "下へ" }).click();
  await expect.poll(async () => (await names(page)).slice(0, 2)).toEqual([order[1], order[0]]);
  await page.setViewportSize({ width: 768, height: 1000 });
  await expect(board(page)).not.toHaveClass(/my-dashboard__parts--grid/);
  expect(await names(page)).toEqual(DEFAULT); // 保存の items の並びは変えていない
  await expect(page.getByTestId("my-part-resize")).toHaveCount(0);
});
