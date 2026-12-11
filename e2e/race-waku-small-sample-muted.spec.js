// 枠別情報タブの少ない母数の値（ST考察・コース別成績・今日の枠）の字が、30走未満の薄い字と同じ --text-muted であることを、
// ライトとダークで守る（共通部品の推奨 A。H5 オーナー承認 12/10。以前の --text-secondary は本文と見分けにくかった）
import { test, expect } from "./fixtures.js";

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

const RACE = "/race/2026-09-27-02-11";
const CASES = [
  { name: "ST考察の少ない走数の値", sel: ".rsc-value.is-small-sample", html: '<span class="rsc-value is-small-sample" data-probe>0.15</span>' },
  { name: "コース別成績の少ない走数の値", sel: ".rwit-grid-value.is-small-sample", html: '<span class="rwit-grid-value is-small-sample" data-probe>20%</span>' },
  { name: "コース別成績の少ない走数", sel: ".rwit-grid-n.is-small-sample", html: '<span class="rwit-grid-n is-small-sample" data-probe>3</span>' },
  { name: "今日の枠の少ない走数の値", sel: ".rwit-today-value.is-small-sample", html: '<span class="rwit-today-value is-small-sample" data-probe>20%</span>' },
  { name: "今日の枠の少ない走数", sel: ".rwit-today-n-td.is-small-sample", html: '<table><tbody><tr><td class="rwit-today-n-td is-small-sample" data-probe>3</td></tr></tbody></table>' },
];

for (const theme of ["light", "dark"]) {
  test(`${theme}: 枠別情報の少ない母数の値は --text-muted`, async ({ page }) => {
    test.slow();
    await page.addInitScript((t) => localStorage.setItem("ryujin-radar-theme", t), theme);
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
    for (const c of CASES) {
      const { got, want } = await mutedOf(page, c.sel, c.html);
      expect(got, c.name).toBe(want);
    }
  });
}
