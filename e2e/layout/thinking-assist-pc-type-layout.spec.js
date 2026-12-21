// 思考アシストの PC の字の段（オーナー承認 2026-12-08）: 1200px 以上は盤・頭・足の字が 13px 未満にならず、ページは横にはみ出さない
// 当てる所は src/components/race/assist/ThinkingAssist.css の末尾、値は src/styles/design-tokens.css の --font-size-pc-*
import { test, expect } from "../fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "../thinking-assist-fixture.js";

/** .ta-page の中で字を持つ要素（SVG の図の字は除く）のうち、min px 未満の物を「クラス 大きさ」で返す */
const smallTexts = (page, min) =>
  page.evaluate((min) => {
    const out = new Set();
    for (const el of document.querySelectorAll(".ta-page *")) {
      if (el.closest("svg")) continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      if (!el.getBoundingClientRect().width) continue;
      const px = parseFloat(getComputedStyle(el).fontSize);
      if (px < min) out.add(`${el.className?.toString().split(" ")[0] || el.tagName} ${px}`);
    }
    return [...out];
  }, min);

test.describe("レイアウト: 思考アシストの PC の字の段", () => {
  test("1200px 以上は字が 13px 未満にならない。1199px 以下は 10.4px の字が残る（スマホの段は変えない）", async ({
    page,
  }) => {
    await routeThinkingAssistV16(page);
    await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
    await expect(page.locator(".ta-lane").first()).toBeVisible({ timeout: 30000 });
    // 1440px 以上は下の帯の代わりに右の買い目の面（思考アシストの PC 案A 2/2、オーナー 2026-12-09）
    await expect(
      page.locator(page.viewportSize().width >= 1440 ? ".ta-rail-bet" : ".ta-foot"),
    ).toBeVisible();
    const wide = page.viewportSize().width >= 1200;
    const small = await smallTexts(page, 13);
    if (wide) expect(small, "13px 未満の字").toEqual([]);
    else expect(small.length, "1199px 以下は前のまま").toBeGreaterThan(0);
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over, "ページの横のはみ出し").toBeLessThanOrEqual(1);
  });
});
