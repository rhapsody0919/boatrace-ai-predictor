// 「?」（TermHintButton）の共通の作り: 狭い画面でも吹き出しを 320px まで広げ、開いた「?」の字を地の色と見分けられる色にし、
// 読み上げに吹き出しを結び、Esc で閉じて「?」へ戻る（2026-11-30 オーナー「「?」の共通の不具合も直す」、visual-designer の指摘）
import { test, expect } from "./fixtures.js";

// WCAG の相対輝度とコントラスト比（rgb(...) の文字列から）
function contrast(a, b) {
  const lum = (rgb) => {
    const [r, g, bl] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

async function openVenue(page, width, theme) {
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/api/predictions/**", (route) =>
    route.fulfill({ json: { generatedAt: null, updatedAt: null, races: [] } }),
  );
  await page.goto("/venue/22", { waitUntil: "domcontentloaded" });
  const table = page.getByTestId("venue-course-table");
  await expect(table).toBeVisible({ timeout: 20000 });
  await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
  return table.locator("thead .term-hint__button");
}

for (const width of [375, 1440]) {
  test(`吹き出しは 320px（画面が狭ければ左右 8px を残す）で画面からはみ出さない ${width}px`, async ({ page }) => {
    const button = await openVenue(page, width, "light");
    await button.click();
    const box = await page.locator(".term-hint__popover").boundingBox();
    expect(box.width).toBeGreaterThan(Math.min(320, width - 16) - 2);
    expect(box.width).toBeLessThanOrEqual(Math.min(320, width - 16) + 1);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  });
}

for (const theme of ["light", "dark"]) {
  test(`開いた「?」の字と地のコントラストが 4.5 以上 ${theme}`, async ({ page }) => {
    const button = await openVenue(page, 375, theme);
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    const { fg, bg } = await button.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { fg: cs.color, bg: cs.backgroundColor };
    });
    expect(contrast(fg, bg), `${fg} / ${bg}`).toBeGreaterThanOrEqual(4.5);
  });
}

test("開いた吹き出しをボタンの aria-controls で結び、Esc で閉じて「?」へ戻る", async ({ page }) => {
  const button = await openVenue(page, 375, "light");
  await expect(button).not.toHaveAttribute("aria-controls", /.+/);
  await button.click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover).toBeVisible();
  const id = await popover.getAttribute("id");
  expect(id).toBeTruthy();
  await expect(button).toHaveAttribute("aria-controls", id);
  await expect(button).toHaveAttribute("aria-describedby", id);
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await expect(button).toBeFocused();
});

test("表の列見出しの「?」は、上に余裕があれば上に開き、下の表を覆わない", async ({ page }) => {
  const button = await openVenue(page, 375, "light");
  // 見出しを画面の中ほどへ（上に吹き出しの入る高さを空ける）
  await button.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 450));
  const b = await button.boundingBox();
  await button.click();
  const p = await page.locator(".term-hint__popover").boundingBox();
  expect(p.y + p.height).toBeLessThanOrEqual(b.y + 1);
});
