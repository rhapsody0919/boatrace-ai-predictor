// 思考アシストの展示の帯で、今日の区分（金を混ぜた地）に出る「N件だけ」の字が、地に対して 4.5:1 以上で読めることを
// ライトとダークで守る（#4686 で --text-muted にした後、ライトは計算で 4.0〜4.2:1 と出た。窓口 2026-12-10）
import { test, expect } from "./fixtures.js";
import { THINKING_ASSIST_RACE, routeThinkingAssistV16 } from "./thinking-assist-fixture.js";

// 今日の帯の行に「N件だけ」の字を足し、字の色と、祖先の背景を重ねた実際の地の色との比を読む
function contrastInTodayBand() {
  const parse = (s) => {
    const m = s.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/);
    if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] === undefined ? 1 : +m[4]];
    const r = s.match(/rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/);
    if (!r) throw new Error(`色を読めない: ${s}`);
    return [+r[1], +r[2], +r[3], r[4] === undefined ? 1 : +r[4]];
  };
  const row = document.querySelector(".ta-band-today");
  const few = document.createElement("span");
  few.className = "ta-band-few";
  few.textContent = "3件だけ";
  row.append(few);
  const layers = [];
  for (let el = row; el; el = el.parentElement) layers.push(parse(getComputedStyle(el).backgroundColor));
  let bg = [255, 255, 255];
  for (const [r, g, b, a] of layers.reverse()) bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];
  const fg = parse(getComputedStyle(few).color);
  const body = parse(getComputedStyle(row).color);
  few.remove();
  const lum = ([r, g, b]) => [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })
    .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  return { onBg: ratio(fg, bg), vsBody: ratio(fg, body) };
}

for (const theme of ["light", "dark"]) {
  test(`${theme}: 今日の帯の「N件だけ」は地に 4.5:1 以上`, async ({ page }) => {
    test.slow();
    await page.addInitScript((t) => localStorage.setItem("ryujin-radar-theme", t), theme);
    await routeThinkingAssistV16(page);
    await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
    await page.getByRole("tablist", { name: "見方" }).getByRole("tab", { name: "展開", exact: true }).click();
    await expect(page.locator(".ta-band-today").first()).toBeVisible();
    const { onBg, vsBody } = await page.evaluate(contrastInTodayBand);
    console.log(`RATIO ${theme} onBg=${onBg.toFixed(2)} vsBody=${vsBody.toFixed(2)}`);
    expect(onBg).toBeGreaterThanOrEqual(4.5);
    // 本文（--text-secondary の 1.4:1）より本文から離れていること。目安（根拠: オーナー 2026-12-09 が 1.4:1 を退けた）
    expect(vsBody).toBeGreaterThan(1.8);
  });
}
