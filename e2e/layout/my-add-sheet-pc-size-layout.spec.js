// /my の＋パネルの板: 1024px 以上は字と形の見本が大きく、幅は画面に比例して広がる（1024px は下限の 420px）。768px は今のまま。どの幅でも横にはみ出さない
import { test, expect } from "../fixtures.js";

async function openSheet(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "＋ パネル", exact: true }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg).toBeVisible({ timeout: 20000 });
  return dlg;
}

const measure = (dlg) => dlg.evaluate((el) => {
  const pic = el.querySelector(".my-add-sheet__pic").getBoundingClientRect();
  const row = getComputedStyle(el.querySelector(".my-add-sheet__opt"));
  const font = (sel) => getComputedStyle(el.querySelector(sel)).fontSize;
  return { name: font(".my-add-sheet__board-name"), hint: font(".my-add-sheet__hint"), sheet: el.getBoundingClientRect().width, scroll: el.scrollWidth - el.clientWidth, picW: pic.width, font: row.fontSize };
});

for (const [width, wide] of [[768, false], [1024, true], [1440, true], [1920, true]]) {
  test(`${width}px: 板は${wide ? "大きく（幅・字・見本）" : "今の大きさ（幅 420px・字 13px）"}で、横にはみ出さない`, async ({ page }) => {
    const m = await measure(await openSheet(page, width));
    expect(m.scroll).toBe(0);
    if (wide) {
      expect(m.sheet).toBeGreaterThan(width === 1024 ? 419 : 500);
      expect(m.sheet).toBeLessThanOrEqual(672 + 1);
      expect(m.font).toBe("15px");
      expect(m.name).toBe("15px"); // 上の「いまのボードの並び」の名前も下の候補と同じ大きさ
      expect(m.hint).toBe("13px");
      expect(m.picW).toBeGreaterThanOrEqual(92);
    } else {
      expect(m.sheet).toBeLessThanOrEqual(420 + 1);
      expect(m.font).toBe("13px");
    }
  });
}

test("1440px の板が広がっても、1920px のほうが広く、上限（672px）を越えない", async ({ page }) => {
  const a = await measure(await openSheet(page, 1440));
  const b = await measure(await openSheet(page, 1920));
  expect(b.sheet).toBeGreaterThan(a.sheet);
  expect(b.sheet).toBeLessThanOrEqual(672 + 1);
});
