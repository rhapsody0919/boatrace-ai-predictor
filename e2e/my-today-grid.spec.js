// /my の今日のボードを PC（1440px）で好きな位置に置く（オーナー 2026-12-21「今日はサイズを変えられない」、ADR-0108 の追記と同じ格子）。
// ⠿ を掴んで動かすと置き場（item の pc）が全部の部品に残り、右下の取っ手で幅を変える。375px は今までどおり縦1列
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";
const DEFAULT = ["締切が近いレース", "今日のイン崩れ注意度", "今日の SG・G1", "お気に入り選手の出走", "勝率の変化", "今日の開催"];
const board = (page) => page.getByTestId("my-today-board");
const names = (page) => board(page).locator(".my-part__title h2").allTextContents();
const part = (page, name) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: name }) });
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const grip = (page, name) => page.getByRole("button", { name: `${name}を動かす` });

async function open(page, width = 1440) {
  await page.setViewportSize({ width, height: 1000 });
  await page.addInitScript(() => { localStorage.setItem("boatai:cookie-consent", "rejected"); localStorage.setItem("boatai-user:my-save-notice-dismissed", "1"); }); // 初回の保存の案内は閉じた状態から始める（案内が板を押し下げると、取っ手の座標がずれる）
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(board(page)).toBeVisible({ timeout: 20000 });
}

async function dragBy(page, el, dx, dy) {
  const b = await el.boundingBox();
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

test("PC: ⠿ で右の部品を左上へ動かすと格子になり、全部の部品の置き場が保存に残る。再読みでも残る", async ({ page }) => {
  await open(page);
  expect(await names(page)).toEqual(DEFAULT);
  const step = (await board(page).boundingBox()).width / 2;
  const top = (await part(page, DEFAULT[0]).boundingBox()).y;
  const from = await grip(page, DEFAULT[1]).boundingBox();
  await dragBy(page, grip(page, DEFAULT[1]), -step, top - from.y - 4);
  await expect(board(page)).toHaveClass(/my-dashboard__parts--grid/);
  const items = (await stored(page)).items;
  expect(items.every((it) => it.pc?.v === 1)).toBe(true);
  expect(items.find((it) => it.card === "my.todayInCaution").pc).toMatchObject({ x: 0, y: 0 });
  expect((await names(page))[0]).toBe(DEFAULT[1]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(board(page)).toBeVisible({ timeout: 20000 });
  expect((await names(page))[0]).toBe(DEFAULT[1]);
});

test("右下の取っ手を右へ引くと幅が変わり、上限まで広げた部品は ⋯ の「幅 ＋」を押せなくなる", async ({ page }) => {
  await open(page);
  const width = (await board(page).boundingBox()).width;
  await dragBy(page, part(page, DEFAULT[0]).getByTestId("my-part-resize"), width / 12, 0);
  const pc = (await stored(page)).items.find((it) => it.card === "my.upcomingDeadline").pc;
  expect(pc.w).toBeGreaterThan(6);
  await part(page, DEFAULT[0]).getByRole("button", { name: `${DEFAULT[0]}のメニュー` }).click();
  await expect(page.getByRole("menuitem", { name: "幅 ＋" })).toBeEnabled();
  for (let i = 0; i < 12; i += 1) {
    const plus = page.getByRole("menuitem", { name: "幅 ＋" });
    if (await plus.isDisabled()) break;
    await plus.click();
  }
  await expect(page.getByRole("menuitem", { name: "幅 ＋" })).toBeDisabled();
  await expect(page.getByRole("note").filter({ hasText: /このパネルは幅 8 列まで/ })).toBeVisible(); // 上限で止まった理由
});

test("6px 未満の動きは何も書かない。375px は縦1列で取っ手を出さない", async ({ page }) => {
  await open(page);
  await dragBy(page, grip(page, DEFAULT[1]), 4, 0);
  expect(await stored(page)).toBeNull();
  await expect(board(page)).not.toHaveClass(/my-dashboard__parts--grid/);
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByTestId("my-part-resize")).toHaveCount(0);
});

test("初めて開いた PC でも ⋯ に幅・高さの札があり、押すと格子になって全部の置き場が残る（今日の部品が「変えられない」に見えない）", async ({ page }) => {
  await open(page);
  expect(await stored(page)).toBeNull();
  await part(page, DEFAULT[0]).getByRole("button", { name: `${DEFAULT[0]}のメニュー` }).click();
  await page.getByRole("menuitem", { name: "高さ ＋" }).click();
  await expect(board(page)).toHaveClass(/my-dashboard__parts--grid/);
  const items = (await stored(page)).items;
  expect(items.every((it) => it.pc?.v === 1)).toBe(true);
  expect(items.find((it) => it.card === "my.upcomingDeadline").pc.h).toBeGreaterThanOrEqual(7);
});
