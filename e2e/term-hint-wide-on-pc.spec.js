// 上下どちらにも入らない長い「?」の説明は、PC（1024px 以上）で吹き出しを 480px まで広げて最後まで出し、
// スマホは今までどおり 320px で下端をぼかす（1440×900 で展示情報の「?」の凡例の後半が隠れた。ファン評価 2026-12-15 の P2）
import { test, expect } from "./fixtures.js";
import { stubRacerScopedRuns, runDates } from "./racer-scoped-stub.js";

test.describe.configure({ timeout: 120000 });

const RACE = "/race/2026-09-27-02-11";

function runs() {
  const kinds = [
    ...Array(25).fill({ course: 1, rank1: 1, technique: "逃げ" }),
    ...Array(5).fill({ course: 1, rank1: 3, technique: "まくり" }),
    ...Array(4).fill({ course: 1, rank1: 2, technique: "差し" }),
  ];
  const dates = runDates(kinds.length);
  return kinds.map((k, i) => ({ ...k, date: dates[i], venue: 5 }));
}

async function openLongHint(page, width, height) {
  await page.setViewportSize({ width, height });
  await stubRacerScopedRuns(page, runs());
  await page.goto(RACE, { waitUntil: "domcontentloaded" });
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  const button = page.locator(".rsc-title .term-hint__button");
  await expect(button).toBeVisible({ timeout: 60000 });
  // 字の読み込みが終わってから開く（終わる前に開くと中身を短く測り、広げる判定が揺れる）
  await page.evaluate(() => document.fonts.ready);
  // 「?」を画面の中ほどに置き、上の節の読み込みで動かなくなるまで待つ。動いている間に押すと、Playwright が
  // 押す前に「?」を画面の端へ送り直し（CI で y=881/900）、上下の片方に入るので広げない（正しい動き）のに落ちた
  let box = null;
  await expect
    .poll(async () => {
      await button.evaluate((n) => n.scrollIntoView({ block: "center" }));
      const a = await button.boundingBox();
      await page.waitForTimeout(300);
      box = await button.boundingBox();
      return a.y === box.y && Math.abs(box.y + box.height / 2 - height / 2) < 60;
    }, { timeout: 30000 })
    .toBe(true);
  await button.click();
  // 押す前に送り直されていない（中ほどのまま）
  expect(await button.boundingBox()).toEqual(box);
  const note = page.getByRole("note");
  await expect(note).toBeVisible();
  return { note, box };
}

test("1440×900: 入らない長い説明は 480px に広げ、ぼかさずに最後まで出す", async ({ page }) => {
  const { note, box } = await openLongHint(page, 1440, 900);
  const m = await note.evaluate((n) => ({ ...n.getBoundingClientRect().toJSON(), scroll: n.scrollHeight, client: n.clientHeight }));
  expect(m.width).toBeGreaterThan(478);
  expect(m.width).toBeLessThanOrEqual(481);
  expect(m.right).toBeLessThanOrEqual(1440);
  await expect(note).not.toHaveClass(/term-hint__popover--scrolls/);
  expect(m.scroll).toBeLessThanOrEqual(m.client + 1);
  // 押した「?」を覆わない
  expect(m.top < box.y + box.height && m.bottom > box.y).toBe(false);
});

test("375×812: スマホは 320px 以下のまま（広げない）", async ({ page }) => {
  const { note } = await openLongHint(page, 375, 812);
  const w = await note.evaluate((n) => n.getBoundingClientRect().width);
  expect(w).toBeLessThanOrEqual(Math.min(320, 375 - 16) + 1);
});
