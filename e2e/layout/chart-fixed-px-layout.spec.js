// 固定の px で描いていた図が、箱の幅に追従し、字が画面の上で目安以上になる（2026-12-17）。
// 目安: スマホ・タブレット（1023px 以下）は 11px、PC（1024px 以上）は 13px。表の線の流用で、グラフ用の根拠は無い。
// 2026-12-16 の実測: 今節の着順は 300×140 固定で字 10px（PC は箱 958px に 300px のまま）、
// 枠番別回収率の推移は PC で 400px 止まり・スマホ 9.3px、追い風・向かい風の絵は 160×64 固定で字 9px。
// SVG の中の字は getScreenCTM の倍率を掛けて測る
import { test, expect } from "../fixtures.js";

const floorPx = (width) => (width >= 1024 ? 13 : 11);

/** svg の画面の上の字の最小、箱（親の中身）の幅に対する svg の幅、svg の外へはみ出した字 */
const measure = (loc) =>
  loc.evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    const parent = svg.parentElement;
    const pcs = getComputedStyle(parent);
    const inner = parent.getBoundingClientRect().width - parseFloat(pcs.paddingLeft) - parseFloat(pcs.paddingRight);
    let min = Infinity;
    let who = "";
    const cut = [];
    for (const t of svg.querySelectorAll("text")) {
      const b = t.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      const m = t.getScreenCTM();
      const px = parseFloat(getComputedStyle(t).fontSize) * (m ? Math.hypot(m.a, m.b) : 1);
      const label = t.textContent.trim().slice(0, 12);
      if (px < min) {
        min = px;
        who = label;
      }
      if (b.left < box.left - 2 || b.right > box.right + 2 || b.top < box.top - 2 || b.bottom > box.bottom + 2) cut.push(label);
    }
    return { svg: Math.round(box.width), inner: Math.round(inner), min: Math.round(min * 10) / 10, who, cut };
  });

const expectReadable = async (page, loc, label, { follow }) => {
  await expect(loc).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(600);
  const m = await measure(loc);
  const floor = floorPx(page.viewportSize().width);
  expect(m.min, `${label}（図 ${m.svg}px・箱 ${m.inner}px）の最小の字 ${m.who}`).toBeGreaterThanOrEqual(floor - 0.05);
  expect(m.cut, `${label}: 図の外へはみ出す字`).toEqual([]);
  expect(m.svg, `${label}: 図が箱に収まる`).toBeLessThanOrEqual(m.inner + 1);
  if (follow) expect(m.svg, `${label}: 図が箱の幅に追従する`).toBeGreaterThanOrEqual(m.inner - 2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${label}: 横あふれ`).toBeLessThanOrEqual(1);
};

test.describe("レイアウト: 固定の px だった図の追従と字", () => {
  test("選手ページ: 今節の着順と枠番別回収率の推移は箱の幅に追従する", async ({ page }) => {
    await page.goto("/racer/4320", { waitUntil: "domcontentloaded" });
    await expectReadable(page, page.getByTestId("racer-meet-finish-line"), "今節の着順", { follow: true });
    const fold = page.locator("#racer-filtered details.racer-return-fold");
    await expect(fold).toHaveCount(1, { timeout: 30000 });
    await fold.locator("summary").click();
    await expectReadable(page, fold.locator(".rbr-chart"), "枠番別回収率の推移", { follow: true });
  });

  test("決まり手分析の天候: 追い風・向かい風の絵は箱の幅に追従し（最大 240px）、字が 11px 以上", async ({ page }) => {
    await page.goto("/winning-technique?tab=weather", { waitUntil: "domcontentloaded" });
    const svg = page.locator(".wie-diagram svg").first();
    await expectReadable(page, svg, "追い風・向かい風の絵", { follow: false });
    const m = await measure(svg);
    expect(m.svg, "箱が 240px 以上なら 240px まで広がる").toBeGreaterThanOrEqual(Math.min(m.inner, 240) - 2);
  });
});
