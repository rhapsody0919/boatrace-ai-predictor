// /poirot の図の説明の字（SVG の text）が、ダークでも読める: 字の色と、字の後ろの色（重なる図形の塗り、無ければページの背景）の
// コントラスト比が 4.5 以上（大きい字は 3 以上）。ページ背景に直接乗る字を生の灰（#64748b・#94a3b8）にするとダークで沈む（審査 P2、2026-12-16）
import { test, expect } from "../fixtures.js";

const parse = (s) => {
  const [r, g, b, a = 1] = s.match(/rgba?\(([^)]+)\)/)[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return { r, g, b, a };
};
const lum = ({ r, g, b }) => {
  const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** 図の字ごとに、字の色・後ろの色（字の中心を含む図形のうち一番後ろの塗り、無ければページの背景）・字の大きさをブラウザで集める */
const collectTexts = (page) =>
  page.evaluate(() => {
    const opaque = (s) => {
      const m = s.match(/rgba?\(([^)]+)\)/);
      return !!m && (m[1].split(/[ ,/]+/)[3] ?? "1") !== "0";
    };
    const pageBg = (el) => {
      for (let e = el; e; e = e.parentElement) {
        if (opaque(getComputedStyle(e).backgroundColor)) return getComputedStyle(e).backgroundColor;
      }
      return "rgb(255, 255, 255)";
    };
    const out = [];
    for (const svg of document.querySelectorAll(".explanation-diagram svg")) {
      const shapes = [...svg.querySelectorAll("rect, ellipse, circle, polygon")];
      for (const t of svg.querySelectorAll("text")) {
        const tr = t.getBoundingClientRect();
        if (!t.textContent.trim() || tr.width === 0) continue;
        const cx = tr.left + tr.width / 2;
        const cy = tr.top + tr.height / 2;
        const behind = shapes.filter((s) => {
          const r = s.getBoundingClientRect();
          return opaque(getComputedStyle(s).fill) && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
        });
        const m = t.getScreenCTM();
        const cs = getComputedStyle(t);
        out.push({
          text: t.textContent.trim().slice(0, 18),
          fg: cs.fill,
          bg: behind.length ? getComputedStyle(behind[behind.length - 1]).fill : pageBg(svg),
          onShape: behind.length > 0,
          size: parseFloat(cs.fontSize) * Math.hypot(m.a, m.b),
          bold: Number(cs.fontWeight) >= 700,
        });
      }
    }
    return out;
  });

const measureTexts = async (page) =>
  (await collectTexts(page)).map((m) => ({
    ...m,
    ratio: ratio(parse(m.fg), parse(m.bg)),
    large: m.size >= 24 || (m.bold && m.size >= 18.66),
    where: m.onShape ? "図形" : "ページ",
  }));

for (const theme of ["dark", "light"]) {
  test(`/poirot の図の字は ${theme} で読める（4.5 以上、大きい字は 3 以上）`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("ryujin-radar-theme", t), theme);
    await page.goto("/poirot", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".explanation-diagram svg").first()).toBeVisible({ timeout: 30000 });
    await page.locator(".explanation-details > summary").click();
    const measured = await measureTexts(page);
    expect(measured.length, "測れた字の数").toBeGreaterThan(20);
    const bad = measured.filter((m) => m.ratio < (m.large ? 3 : 4.5)).map((m) => `${m.ratio.toFixed(2)} ${m.fg} on ${m.where} 「${m.text}」`);
    expect(bad, `コントラスト不足の字（${theme}）`).toEqual([]);
  });
}
