// 風と1コースの1着率の「強風のときの会場別の変化」: 会場平均との差を、0（会場平均）の点線から左右へ伸びる棒で出す
// （2026-12-03 オーナー: 差の数字の列は直感的に分かりにくい）。切り替えの両方で、下がる会場の棒は点線から左、
// 上がる会場は右に伸び、棒の先の差の数字が会場名の列へはみ出さず、表が横に溢れないこと。320px でも見る。
// 値は静的な public/data/weather-in-escape.json（DB を読まない）
import { test, expect } from "../fixtures.js";

const box = (el) => el.evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { left: r.left, right: r.right, width: r.width };
});

test("レイアウト: 強風のランキングの差は0の点線から左右に伸びる棒で、数字が会場名の列へはみ出さない", async ({
  page,
}, testInfo) => {
  await page.goto("/winning-technique?tab=weather&venue_code=1", {
    waitUntil: "domcontentloaded",
  });
  const table = page.getByTestId("wie-ranking");
  await table.waitFor({ timeout: 30000 });
  const card = table.locator("xpath=ancestor::section[1]");
  const widths = testInfo.project.name === "layout-mobile" ? [375, 320] : [null];
  for (const width of widths) {
    if (width) await page.setViewportSize({ width, height: 900 });
    for (const key of ["追い風・強", "向かい風・強"]) {
      await card.getByRole("button", { name: key }).click();
      const rows = table.locator("tbody tr");
      await expect(rows).toHaveCount(19);
      const wrap = await table.evaluate((t) => {
        const w = t.closest(".wie-table-wrap");
        return w.scrollWidth - w.clientWidth;
      });
      expect(wrap, `${width ?? "既定"}px ${key}: 表の横の溢れ`).toBeLessThanOrEqual(1);
      let signs = new Set();
      for (let i = 0; i < 19; i++) {
        const row = rows.nth(i);
        const venue = await box(row.locator("td").nth(1));
        const zero = await box(row.locator(".wie-rank-zero"));
        const bar = await box(row.locator(".wie-rank-bar"));
        const diff = await box(row.locator(".wie-rank-diff"));
        const text = await row.locator(".wie-rank-diff").textContent();
        const where = `${width ?? "既定"}px ${key} ${i + 1}行目（${text}）`;
        if (text.startsWith("−")) {
          // 下がる会場: 棒の右の端が点線（0）に付き、左へ伸びる
          expect(Math.abs(bar.right - zero.left), where).toBeLessThanOrEqual(2);
          expect(bar.width, where).toBeGreaterThan(0);
          signs.add("minus");
        } else if (text.startsWith("+")) {
          expect(Math.abs(bar.left - zero.left), where).toBeLessThanOrEqual(2);
          signs.add("plus");
        }
        // 差の数字は棒の左（上がる会場は点線の左）に置き、会場名の列へはみ出さない
        expect(diff.right, where).toBeLessThanOrEqual(Math.min(bar.left, zero.left) + 1);
        expect(diff.left, where).toBeGreaterThanOrEqual(venue.right - 1);
      }
      // 切り替えの両方に、下がる会場と上がる会場がある（左右の両方の向きを見た）
      expect([...signs].sort(), key).toEqual(["minus", "plus"]);
    }
  }
});
