import { test, expect } from "./fixtures.js";

/**
 * /accuracy のイン崩れ注意度の実績: 着順の内訳の棒の中の字（2着・3着の %）が、ライトとダークで color-contrast を満たす。
 * 2着の帯が 45% だった頃、ダークで字が 3.5:1 になり e2e/smoke/contrast.spec.js を落とした（2026-11-30、本番の集計が
 * 字の出る幅に変わったときだけ出た）。字が必ず出る集計に差し替え、DB の値に依らず確かめる。
 */

const sums = (n, win, second, third) => ({ n, nonWin: n - win, second, third, out3: n - win - second - third });
const PRE = {
  from: "2025-06-01",
  to: "2026-10-10",
  base: sums(72000, 39600, 14400, 7200),
  byLevel: {
    high: sums(19200, 6720, 4800, 2880),
    mid: sums(31200, 17520, 6240, 3120),
    low: sums(21360, 15360, 3360, 1200),
  },
  sparse: { n: 240, nonWin: 120 },
};

for (const theme of ["light", "dark"]) {
  test(`/accuracy（${theme}）: 内訳の棒の中の字に color-contrast 違反が無い`, async ({ page }) => {
    const { default: AxeBuilder } = await import("@axe-core/playwright");
    await page.addInitScript((t) => {
      localStorage.setItem("boatai-language", "ja");
      localStorage.setItem("ryujin-radar-theme", t);
    }, theme);
    await page.route("**/rest/v1/accuracy_cache*", (route) =>
      route.fulfill({
        status: 200,
        json: route.request().url().includes("in_caution_accuracy")
          ? [{ data: { calculatedAt: "2026-11-29T17:40:00Z", def: "gapband-r-v1", prelaunch: PRE, postlaunch: null } }]
          : [],
      }),
    );
    await page.goto("/accuracy");
    // 2着・3着の字（8%以上の帯だけ。崩れやすい・中くらいの2つと堅めの2着で5つ）が棒の中に出るまで待つ
    const labels = page.locator(".ica .icl-seg--second:not(:empty), .ica .icl-seg--third:not(:empty)");
    await expect(labels).toHaveCount(5, { timeout: 20000 });
    const results = await new AxeBuilder({ page }).include(".ica").withRules(["color-contrast"]).analyze();
    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  });
}
