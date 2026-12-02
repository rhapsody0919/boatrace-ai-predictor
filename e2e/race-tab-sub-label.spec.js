// レース詳細のタブの2行目（龍神ソナーの「類似レース」・直前情報の「進入・展示」）を守る（導線の直し、オーナー 12/1）。
// 括弧は読み上げだけに置き、読み上げの名前は見える字を含む（aria-label で上書きしない。wording-editor）。en は主の名前を「Sonar」に縮め、
// 読み上げだけに「Ryujin」を補う
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-21-02-05";

const CASES = [
  {
    lang: "",
    sonar: { name: /^龍神ソナー\s?（類似レース）$/, main: "龍神ソナー", sub: "類似レース" },
    beforeInfo: { name: /^直前情報\s?（進入・展示）$/, main: "直前情報", sub: "進入・展示" },
  },
  {
    lang: "/en",
    sonar: { name: /^Ryujin Sonar \(Similar\)$/, main: "Sonar", sub: "Similar" },
    beforeInfo: { name: /^Just Before \(Exhibition\)$/, main: "Just Before", sub: "Exhibition" },
  },
];

for (const { lang, sonar, beforeInfo } of CASES) {
  test(`${lang || "ja"}: 龍神ソナーと直前情報のタブは2行目に小さい字を出し、読み上げは括弧つきでつなぐ`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${lang}${RACE}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".race-tabs-btn").first()).toBeVisible({ timeout: 30000 });
    for (const [id, want] of [["sonar", sonar], ["beforeInfo", beforeInfo]]) {
      const tab = page.locator(`.race-tabs-btn[data-tab-id="${id}"]`);
      // 主の名前と2行目は別の塊なので、ja は括弧の前に空白が1つ入る（読み上げの意味は同じ）
      await expect(page.getByRole("tab", { name: want.name })).toHaveCount(1);
      // 見える字は主の名前と2行目だけ（括弧・Ryujin は見えない）
      const seen = await tab.evaluate((el) => {
        const text = (sel) => el.querySelector(sel)?.innerText.trim() ?? null;
        const hidden = [...el.querySelectorAll(".race-tabs-sr-only")].map((s) => s.getBoundingClientRect().width);
        return { main: text(".race-tabs-btn-main"), sub: text(".race-tabs-btn-sub"), hidden };
      });
      expect(seen.main.replace(/^Ryujin\s*/, "")).toBe(want.main);
      expect(seen.sub.replace(/[（）()\s]/g, "")).toBe(want.sub.replace(/\s/g, ""));
      for (const w of seen.hidden) expect(w).toBeLessThanOrEqual(1);
      // 2行目は主の名前より小さい字
      const sizes = await tab.evaluate((el) =>
        [".race-tabs-btn-main", ".race-tabs-btn-sub"].map((sel) => parseFloat(getComputedStyle(el.querySelector(sel)).fontSize)),
      );
      expect(sizes[1]).toBeLessThan(sizes[0]);
    }
  });
}
