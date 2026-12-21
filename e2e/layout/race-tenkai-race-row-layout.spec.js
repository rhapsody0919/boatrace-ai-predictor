// 展開の材料カードのレース単位の1段「外からのまくり系の1着」（設計 docs/design/race-tenkai-materials/race-row.md）。
// 1コースの段と2〜6コースの艇の行の間に全幅で出て、375〜1920px で横にはみ出さない。縦線は同じ表の全体の率（仮の値ではない）
import { test, expect } from "../fixtures.js";

const PATH = "/race/2026-09-27-02-11?tab=waku";

async function openRow(page) {
  await page.route("**/rest/v1/racer_course_technique_stats?*", (route) => route.fulfill({ json: [] }));
  await page.goto(PATH, { waitUntil: "domcontentloaded" });
  const row = page.getByTestId("tenkai-race-row");
  await expect(row).toBeVisible({ timeout: 30000 });
  return row;
}

test.describe("レイアウト: 展開の材料のレース単位の1段", () => {
  test("1コースの段と2〜6コースの行の間に出て、横にはみ出さない", async ({ page }) => {
    const row = await openRow(page);
    const order = await page.evaluate(() => {
      const all = [...document.querySelectorAll("[data-testid='tenkai-materials'] .tenkai-rows > li")];
      const at = (sel) => all.findIndex((e) => e.matches(sel));
      return { nige: at("[data-testid='tenkai-row-1'], .tenkai-row:not(.tenkai-race)"), race: at(".tenkai-race"), groups: all.map((e, i) => (e.classList.contains("tenkai-group") ? i : -1)).filter((i) => i >= 0) };
    });
    expect(order.race, "レース単位の1段は2〜6コースの見出しの前").toBeLessThan(order.groups[order.groups.length - 1]);
    expect(order.race, "レース単位の1段は1コースの行の後").toBeGreaterThan(order.nige);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "ページが横にはみ出さない").toBeLessThanOrEqual(0);
    const rowOverflow = await row.evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(rowOverflow, "1段の中が横にはみ出さない").toBeLessThanOrEqual(0);
    const textOrder = await row.evaluate((e) => {
      const t = e.innerText;
      return { event: t.indexOf("まくり・まくり差しで1着"), count: t.search(/[\d,]+レース中/) };
    });
    expect(textOrder.event, "何の回数かの文は数字より前").toBeGreaterThanOrEqual(0);
    expect(textOrder.event, "何の回数かの文は数字より前").toBeLessThan(textOrder.count);
    const right = await row.evaluate((e) => ({ main: e.querySelector(".tenkai-track").getBoundingClientRect().right, inner: e.querySelector(".tenkai-mtrack").getBoundingClientRect().right }));
    expect(right.inner, "内数の溝の右端は主の溝の右端以内（字下げで右へはみ出さない）").toBeLessThanOrEqual(right.main + 1);
    const nameLines = await row.locator(".tenkai-name").evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
    if (page.viewportSize().width >= 1200) expect(nameLines, "PC では条件の文が1行に収まる").toBe(1);
    const text = await row.innerText();
    expect(text, "条件は枠番ごとの級").toMatch(/1枠[AB][12]・2枠[AB][12]・3〜6枠に/);
    expect(text, "N レース中 k レースの事実").toMatch(/[\d,]+レース中[\d,]+レース/);
    expect(text, "判定の語を作らない").not.toMatch(/壁|有利|不利|注意/);
  });

  test("縦線は全体の率の位置に出て、うち4〜6コースの数は全体の数以下", async ({ page }) => {
    const row = await openRow(page);
    const ticks = await row.locator(".tenkai-tick").evaluateAll((els) => els.map((e) => parseFloat(e.style.left)));
    expect(ticks.length, "主と内数の縦線が2本").toBe(2);
    for (const left of ticks) expect(left).toBeGreaterThan(0), expect(left).toBeLessThan(100);
    const text = await row.innerText();
    const val = (x) => Number(x.replace(/,/g, ""));
    const main = /([\d,]+)レース中([\d,]+)レース/.exec(text);
    const inner = /4〜6コースの艇だけ\s*([\d,]+)レース中([\d,]+)レース・/.exec(text);
    expect(inner, "内数も「N レース中 k レース」で、母数を書く").not.toBeNull();
    expect(val(inner[1]), "内数の母数は主と同じ").toBe(val(main[1]));
    expect(text, "全国の集計と書く").toMatch(/全国の過去のレース/);
    expect(val(inner[2]), "内数 k3 ≤ k2").toBeLessThanOrEqual(val(main[2]));
  });
});
