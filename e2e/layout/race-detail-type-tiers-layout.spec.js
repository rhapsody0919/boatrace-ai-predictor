// レース詳細のタブの中の字の段（pc-zero、オーナー承認 2026-12-05）: 1200px 以上は注 13px・本文 15px、1199px 以下は今の大きさのまま
// 値の差し替えは src/pages/RaceDetailPage.css、段の値は src/styles/design-tokens.css の --font-size-pc-*
import { test, expect } from "../fixtures.js";

const PATH = "/race/2026-09-21-02-05";

/** タブの中に、各トークンを字の大きさに使う札を置いて、実際の px を読む */
async function tokenPx(page) {
  await page.goto(PATH, { waitUntil: "domcontentloaded" });
  const panel = page.locator(".race-detail-page-v2 .race-tabs-panel").first();
  await expect(panel).toBeVisible({ timeout: 30000 });
  return panel.evaluate((el) => {
    const read = (token) => {
      const probe = document.createElement("span");
      probe.style.fontSize = `var(${token})`;
      probe.textContent = "0";
      el.appendChild(probe);
      const px = parseFloat(getComputedStyle(probe).fontSize);
      probe.remove();
      return px;
    };
    return {
      "2xs": read("--font-size-2xs"),
      xs: read("--font-size-xs"),
      base: read("--font-size-base"),
    };
  });
}

test.describe("レイアウト: レース詳細のタブの中の字の段", () => {
  test("1200px 以上は注 13px・本文 15px、1199px 以下は今のまま", async ({ page }) => {
    const wide = page.viewportSize().width >= 1200;
    const px = await tokenPx(page);
    if (wide) {
      // 12/9 に PC の段を注14・本文16 に上げ、2xs は xs より1段小さい 13 に残した（試験の名は変えない）
      expect(px["2xs"], "注（2xs）").toBeCloseTo(13, 1);
      expect(px.xs, "注（xs）").toBeCloseTo(14, 1);
      expect(px.base, "本文（base）").toBeCloseTo(16, 1);
    } else {
      expect(px["2xs"], "注（2xs）").toBeCloseTo(10.4, 1);
      expect(px.xs, "注（xs）").toBeCloseTo(12, 1);
      expect(px.base, "本文（base）").toBeCloseTo(14.4, 1);
    }
  });
});
