import { test, expect } from "../fixtures.js";
import { RACE_ID, serve } from "../outer-alert-live-mock.js";

/** 展示後の予想の表と札: 375・320px で、順位の列が詰まらず、見出しは意味の切れ目で折れ、横にはみ出さない。断りを画面に出す */

test.describe.configure({ timeout: 120_000 });

/** 要素の中の字の外枠（列の幅ではなく字そのもの） */
const inkOf = (el) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  const r = range.getBoundingClientRect();
  return { left: r.left, right: r.right };
};

for (const width of [375, 320])
  test(`${width}px: 順位の列の間・見出しの折れ・はみ出し・断り`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await serve(page);
    await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
    const row = page.getByTestId("oalv-boat-1");
    await expect(row).toContainText("5位タイ", { timeout: 30000 });

    const cells = row.locator(".oalv-cells > *");
    const inks = [];
    for (let i = 0; i < (await cells.count()); i += 1) inks.push(await cells.nth(i).evaluate(inkOf));
    for (let i = 1; i < inks.length; i += 1) expect(inks[i].left - inks[i - 1].right, `列 ${i} と ${i + 1} の間`).toBeGreaterThanOrEqual(8);

    const lines = await page.locator(".oalv-cells__group--measured").evaluate((el) => {
      const node = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.data.includes("順位")).at(-1);
      const walker = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE);
      const range = document.createRange();
      // 「半周ラップの順位」は1行
      range.setStart(walker[walker.indexOf(node) - 1] ?? node, 0);
      range.setEnd(node, node.length);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    });
    expect(lines, "項目名と「の順位」が同じ行").toBe(1);

    // 見出しは自分の枠に収まり（字の幅が端末で違うので、中の字で見る）、列の頭どうしは重ならない
    const group = page.locator(".oalv-cells__group--measured");
    expect(await group.evaluate((el) => el.scrollWidth - el.clientWidth), "まわり足の見出しのはみ出し").toBeLessThanOrEqual(0);
    const heads = page.locator(".oalv-cells--head > span:not(.oalv-cells__group)");
    const headInks = [];
    for (let i = 0; i < (await heads.count()); i += 1) headInks.push(await heads.nth(i).evaluate(inkOf));
    for (let i = 1; i < headInks.length; i += 1) expect(headInks[i].left - headInks[i - 1].right, `列の頭 ${i} と ${i + 1} の間`).toBeGreaterThanOrEqual(2);

    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const card = page.getByTestId("oalv");
    expect(await card.evaluate((el) => el.scrollWidth - el.clientWidth), "カードの中のはみ出し").toBeLessThanOrEqual(0);
    await expect(page.getByTestId("oaba").locator(".oaba-disc")).toContainText("買い目ではありません。");
  });
