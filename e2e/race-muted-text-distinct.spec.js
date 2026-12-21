// 30走未満で薄くした字が、ライトとダークの両方で本文と見分けがつき（2.4:1 以上）、カードの地に読める（4.5:1 以上）ことを守る。
// 以前の --text-secondary は本文とライト 2.36:1・ダーク 1.42:1 で、薄くしたと分からなかった（オーナー 2026-12-09「別の PR で直す」）
import { test, expect } from "./fixtures.js";
import { stubRacerScopedRuns, runDates } from "./racer-scoped-stub.js";

const RACE = "/race/2026-09-27-02-11";

function runs() {
  const kinds = [
    ...Array(15).fill({ course: 1, rank1: 1, technique: "逃げ" }),
    ...Array(2).fill({ course: 1, rank1: 3, technique: "まくり" }),
    { course: 1, rank1: 2, technique: "差し" },
  ];
  const dates = runDates(kinds.length);
  return kinds.map((k, i) => ({ ...k, date: dates[i], venue: 5 }));
}

// rgb(a) の文字列の WCAG の相対輝度の比
function contrast(a, b) {
  const lum = (s) => {
    const [r, g, bl] = s.match(/[\d.]+/g).slice(0, 3).map((v) => Number(v) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

for (const theme of ["light", "dark"]) {
  test(`${theme}: 30走未満の薄い字は本文と見分けがつき、地に読める`, async ({ page }) => {
    // 画面のテーマは保存した選択（localStorage）から決まるので、属性でなく選択を置く
    await page.addInitScript((t) => localStorage.setItem("ryujin-radar-theme", t), theme);
    await stubRacerScopedRuns(page, runs());
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
    const card = page.getByTestId("course1-loss");
    const muted = card.locator(".course1-loss-row.is-muted dd").first();
    await expect(muted).toBeVisible();
    const colors = await card.evaluate((c) => ({
      muted: getComputedStyle(c.querySelector(".course1-loss-row.is-muted dd")).color,
      note: getComputedStyle(c.querySelector(".course1-loss-row.is-muted dd small")).color,
      body: getComputedStyle(c.querySelector(".course1-loss-who")).color,
      bg: getComputedStyle(c).backgroundColor,
    }));
    expect(contrast(colors.muted, colors.body)).toBeGreaterThanOrEqual(2.4);
    expect(contrast(colors.muted, colors.bg)).toBeGreaterThanOrEqual(4.5);
    // 横の（11%）も同じ薄さ。注だけ補助の色のままだと、薄くした値より濃く見えた（visual-designer 2026-12-09）
    expect(colors.note).toBe(colors.muted);
  });
}

// 基本情報タブの出走表（想定1着など）の薄い値も同じ色。ここだけ補助の色のまま残り、タブで薄さが違った（ファン評価 2026-12-09）
for (const theme of ["light", "dark"]) {
  test(`${theme}: 出走表の薄い値も枠別情報と同じ薄い字`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("ryujin-radar-theme", t), theme);
    await page.goto(RACE);
    await page.locator(".race-tabs-btn", { hasText: /^基本情報$/ }).click();
    const muted = page.locator(".drt-value--muted >> visible=true").first();
    await expect(muted).toBeVisible();
    const colors = await muted.evaluate((n) => ({
      muted: getComputedStyle(n).color,
      body: getComputedStyle(n.closest("td, th") ?? n.parentElement).color,
    }));
    expect(contrast(colors.muted, colors.body)).toBeGreaterThanOrEqual(2.4);
  });
}
