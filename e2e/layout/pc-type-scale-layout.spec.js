// PC（1200px 以上）の字の段（オーナー承認 2026-12-09: 注14・本文16・表の数字18、2xs は 13）が全ページの共通の値で当たり、13px 未満の字が1割を超えない。1199px 以下は今の値のまま
// 当てる所は src/styles/design-tokens.css の @media (min-width: 1200px)。ページごとの差し替えに戻すと、差し替えの無いページで小さい字が残る
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "../thinking-assist-fixture.js";

const PAGES = [
  { name: "レース詳細", url: "/race/2026-09-23-09-12", ready: ".race-tabs-panel" },
  { name: "思考アシスト", url: `/race/${THINKING_ASSIST_RACE}/assist`, ready: ".ta-lane" },
  { name: "選手", url: "/racer/4320", ready: "h1", minChars: 2000 },
];

/** 見えている字の数を、計算した字の大きさ（px）ごとに数える。13px 未満の割合と、中身が箱からはみ出す要素の数を返す */
const measure = (page) =>
  page.evaluate(() => {
    let small = 0;
    let all = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const chars = n.textContent.replace(/\s+/g, "").length;
      const el = n.parentElement;
      if (!chars || !el) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      all += chars;
      if (parseFloat(getComputedStyle(el).fontSize) < 12.95) small += chars;
    }
    // 札の箱（級の並び・艇番の小さい丸）は字が上がっても箱からはみ出さない
    const boxes = [...document.querySelectorAll(".ta-cls-box, .rol-boat-badge-xs")].filter(
      (b) => b.getBoundingClientRect().width > 0 && b.scrollWidth > b.clientWidth + 1,
    ).length;
    const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    return { share: all ? small / all : 0, all, boxes, over };
  });

test.describe("レイアウト: PC の字の段（2026-12-09）", () => {
  for (const p of PAGES) {
    test(`${p.name}: 1200px 以上は 13px 未満の字が1割以下、札の箱からはみ出さない`, async ({ page }) => {
      test.skip(page.viewportSize().width < 1200, viewportSkipReason("PC の幅だけ"));
      if (p.url.includes("/assist")) await routeThinkingAssistV16(page);
      await page.goto(p.url, { waitUntil: "domcontentloaded" });
      await expect(page.locator(p.ready).first()).toBeVisible({ timeout: 30000 });
      // 選手のページは見出しが先に出て、表は後から描かれる。字が出そろうまで待つ
      await expect
        .poll(async () => (await measure(page)).all, { timeout: 30000 })
        .toBeGreaterThan(p.minChars ?? 200);
      const m = await measure(page);
      expect(m.share, "13px 未満の字の割合").toBeLessThanOrEqual(0.1);
      expect(m.boxes, "字がはみ出す札の箱").toBe(0);
      expect(m.over, "ページの横のはみ出し").toBeLessThanOrEqual(1);
    });
  }

  test("共通の値は 1200px で PC の段、1199px は今の値", async ({ page }) => {
    test.skip(page.viewportSize().width < 1200, viewportSkipReason("PC の組で幅を変えて見る"));
    await page.goto("/race/2026-09-23-09-12", { waitUntil: "domcontentloaded" });
    const tokens = () =>
      page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement);
        const px = (v) => {
          const probe = document.createElement("span");
          probe.style.fontSize = `var(${v})`;
          document.body.appendChild(probe);
          const size = parseFloat(getComputedStyle(probe).fontSize);
          probe.remove();
          return size;
        };
        return {
          xs2: px("--font-size-2xs"),
          xs: px("--font-size-xs"),
          base: px("--font-size-base"),
          num: px("--font-size-pc-num"),
          raw: cs.getPropertyValue("--font-size-xs").trim(),
        };
      });
    await page.setViewportSize({ width: 1200, height: 800 });
    expect(await tokens()).toMatchObject({ xs2: 13, xs: 14, base: 16, num: 18 });
    await page.setViewportSize({ width: 1199, height: 800 });
    expect(await tokens()).toMatchObject({ xs2: 10.4, xs: 12, base: 14.4 });
  });
});
