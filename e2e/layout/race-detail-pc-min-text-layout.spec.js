// PC（1200px 以上）のレース詳細で、「?」の丸の字と今節タブの推移の図の艇番の札（SVG の字）を 13px 未満にしない
// （オーナー 2026-12-09「PC の全ての画面で文字が小さい」→ PC では 13px 未満を使わない。TermHintButton.css・RaceMeetTab.css）。
// SVG の字は viewBox の縮尺を掛けた画面の上の大きさで測る
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

const PATH = "/race/2026-09-23-09-12?tab=meet";

const shownSizes = (page, selector) =>
  page.locator(selector).evaluateAll((els) =>
    els
      .filter((el) => el.getBoundingClientRect().width > 0)
      .map((el) => {
        let size = parseFloat(getComputedStyle(el).fontSize);
        if (el instanceof SVGElement && el.getScreenCTM) {
          const m = el.getScreenCTM();
          if (m) size *= Math.hypot(m.a, m.b);
        }
        return Math.round(size * 10) / 10;
      }),
  );

test.describe("レイアウト: PC のレース詳細の小さい字", () => {
  test("「?」の字と今節タブの推移の図の字は 13px 以上", async ({ page }) => {
    test.skip(
      page.viewportSize().width < 1200,
      viewportSkipReason("1200px 以上だけの字の段"),
    );
    await page.goto(PATH, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".rmt-spark svg").first()).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".race-meet-tab .trc-svg").first()).toBeVisible();
    await expect(page.locator(".term-hint__button").first()).toBeVisible();

    const hints = await shownSizes(page, ".term-hint__button");
    expect(hints.length, "「?」がある").toBeGreaterThan(0);
    expect(Math.min(...hints), "「?」の字").toBeGreaterThanOrEqual(13);

    // 6艇の推移の図と1艇ずつの小さい図（どちらも共通の推移の図を縮めて描く）
    const charts = await shownSizes(page, ".race-meet-tab .trc-svg text");
    expect(charts.length, "図の字がある").toBeGreaterThan(0);
    expect(Math.min(...charts), "図の字").toBeGreaterThanOrEqual(13);
  });

  test("1199px 以下の「?」は今までの大きさのまま（出走表の見出しの列は 14px）", async ({ page }) => {
    test.skip(
      page.viewportSize().width > 480,
      viewportSkipReason("480px 以下だけの出走表の見出しの列の値"),
    );
    await page.goto("/race/2026-10-09-20-09?tab=basic", { waitUntil: "domcontentloaded" });
    const hint = page.locator(".drt-label-cell .term-hint__button").first();
    await expect(hint).toBeVisible({ timeout: 30000 });
    const box = await hint.boundingBox();
    expect(Math.round(box.width), "出走表の見出しの列の「?」の丸").toBe(14);
  });
});
