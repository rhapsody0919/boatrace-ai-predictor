// レース詳細の少ない母数の印（出走表・直前の走数・龍神ソナー・思考アシスト）の字が、30走未満の薄い字と同じ --text-muted
// であることを、ライトとダークで守る（共通部品の推奨 A、オーナー 2026-12-09「推奨通りで良い」）
import { test, expect } from "./fixtures.js";
import { THINKING_ASSIST_RACE } from "./thinking-assist-fixture.js";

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
  { name: "出走表の走数", open: (p) => p.goto(RACE), sel: ".drt-n-small-sample", html: '<span class="drt-n-small-sample" data-probe>3</span>' },
  {
    name: "龍神ソナーの少ない件数",
    open: async (p) => { await p.goto(RACE); await p.locator(".race-tabs-btn", { hasText: "龍神ソナー" }).click(); },
    sel: ".af-card-few", html: '<span class="af-card-few" data-probe>3</span>',
  },
  {
    name: "龍神ソナーの攻めの少ない件数",
    open: async (p) => { await p.goto(RACE); await p.locator(".race-tabs-btn", { hasText: "龍神ソナー" }).click(); },
    sel: ".af-atk-few", html: '<span class="af-atk-few" data-probe>3</span>',
  },
  { name: "思考アシストの展示の少ない件数", open: (p) => p.goto(`/race/${THINKING_ASSIST_RACE}/assist`), sel: ".ta-band-few", html: '<span class="ta-band-few" data-probe>3</span>' },
  {
    name: "思考アシストの当てにならない数",
    open: (p) => p.goto(`/race/${THINKING_ASSIST_RACE}/assist`),
    sel: ".ta-num-muted b", html: '<span class="ta-num-muted"><b data-probe>3</b></span>',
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
