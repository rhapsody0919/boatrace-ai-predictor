// 分析（勝ち方・攻守）の少ない母数の印の字が、30走未満の薄い字と同じ --text-muted であることを、ライトとダークで守る
// （共通部品の推奨 A、オーナー 2026-12-09「推奨通りで良い」）
import { test, expect } from "./fixtures.js";
import { gotoAnalysisTabOnFixedDate } from "./smoke/helpers.js";

// 部品の CSS が読み込まれるのを待ち、印のクラスを付けた要素を足して字の色を読む。少ない母数の印は全部
// --text-muted（ライト #5e6e84・ダーク 灰400）。以前の --text-secondary は本文と見分けにくかった（オーナー 2026-12-09）
async function mutedOf(page, selector, chain) {
  await page.waitForFunction(
    (sel) => [...document.styleSheets].some((s) => {
      try { return [...s.cssRules].some((r) => r.selectorText?.split(",").map((x) => x.trim()).includes(sel)); } catch { return false; }
    }),
    selector,
    { timeout: 30000 },
  );
  return page.evaluate((html) => {
    const box = document.createElement("div");
    box.innerHTML = `${html}<span data-ref style="color: var(--text-muted)">x</span>`;
    document.body.append(box);
    const target = box.querySelector("[data-probe]");
    const out = { got: getComputedStyle(target).color, want: getComputedStyle(box.querySelector("[data-ref]")).color };
    box.remove();
    return out;
  }, chain);
}

const CASES = [
  {
    name: "全会場の表の少ない会場",
    open: (p) => p.goto("/winning-technique?tab=allvenues&venue_code=4"),
    sel: ".avb-few td", html: '<table><tbody><tr class="avb-few"><td data-probe>3</td></tr></tbody></table>',
  },
  {
    name: "逃げの決まり手の少ない組",
    open: (p) => p.goto("/winning-technique?tab=nige"),
    sel: ".tfg-cell--few .tfg-pct", html: '<div class="tfg-cell--few"><span class="tfg-pct" data-probe>3</span></div>',
  },
  {
    name: "天候の少ない行",
    open: (p) => p.goto("/winning-technique?tab=weather&venue_code=1"),
    sel: ".wie-row__few", html: '<div class="wie-row__few" data-probe>3</div>',
  },
  {
    name: "攻守の少ない帯",
    open: (p) => gotoAnalysisTabOnFixedDate(p, "attackdefense"),
    sel: ".adb-row.is-dim .adb-sum", html: '<div class="adb-row is-dim"><span class="adb-sum" data-probe>3</span></div>',
  },
];

for (const theme of ["light", "dark"]) {
  for (const c of CASES) {
    test(`${theme}: ${c.name}は --text-muted`, async ({ page }) => {
      test.slow();
      await page.addInitScript((t) => localStorage.setItem("ryujin-radar-theme", t), theme);
      await c.open(page);
      const { got, want } = await mutedOf(page, c.sel, c.html);
      expect(got).toBe(want);
    });
  }
}
