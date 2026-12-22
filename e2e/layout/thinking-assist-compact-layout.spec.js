// 思考アシストの PC 案A の詰め（オーナー 2026-12-09）: 1200px 以上は堅い？荒れる？の2本の棒が横に並び、見出しとレンズの問い・ヒントが1行。1199px 以下は今のまま縦に積む
// 当てる所は src/components/race/assist/ThinkingAssist.css の末尾
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "../thinking-assist-fixture.js";

/** 要素の上下（無ければ null） */
const rects = (page) =>
  page.evaluate(() => {
    const box = (e) => {
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    };
    const q = (s) => box(document.querySelector(s));
    return {
      bars: [...document.querySelectorAll(".ta-rough-btn > .baseline-bar")].map(box),
      foot: q(".ta-rough-btn > .ta-rough-foot"),
      row: q(".ta-header-row"),
      sub: q(".ta-header-sub"),
      lensQ: q(".ta-lens .ta-lens-q"),
      hint: q(".ta-lens .ta-hint"),
    };
  });

/** 縦の範囲が重なる＝同じ行に並ぶ */
const sameLine = (a, b) => a.top < b.bottom && b.top < a.bottom;

const check = async (page) => {
  await routeThinkingAssistV16(page);
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.locator(".baseline-bar-track").first()).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".ta-lane").first()).toBeVisible();
  const m = await rects(page);
  expect(m.bars, "堅い？荒れる？の棒は2本").toHaveLength(2);
  const [first, second] = m.bars;
  if (page.viewportSize().width >= 1200) {
    expect(sameLine(first, second), "2本の棒が横に並ぶ").toBe(true);
    expect(second.left).toBeGreaterThan(first.right);
    expect(sameLine(m.foot, first), "材料を見るが棒と同じ行").toBe(true);
    // 右の買い目の面がある 1440〜1599px は本文 1016px なので見出しは2行（思考アシストの PC 案A 2/2、オーナー 2026-12-09）
    const w = page.viewportSize().width;
    expect(sameLine(m.row, m.sub), "見出しの会場の行と天気の行").toBe(w < 1440 || w >= 1600);
    if (m.hint) expect(sameLine(m.lensQ, m.hint), "レンズの問いとヒントが1行").toBe(true);
  } else {
    expect(second.top, "1199px 以下は棒を縦に積む").toBeGreaterThanOrEqual(first.bottom - 1);
  }
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over, "ページの横のはみ出し").toBeLessThanOrEqual(1);
};

test.describe("レイアウト: 思考アシストの PC の上の段の詰め（案A）", () => {
  test("1200px 以上は棒が横に並び、見出し（右の面がある 1440〜1599px を除く）・レンズの問いが1行。1199px 以下は今のまま", async ({ page }) => {
    await check(page);
  });

  // 1280×800・1366×768 が縦の一番足りない幅（骨組みのファン評価）。1440 の組でだけ回す
  for (const width of [1200, 1280, 1366]) {
    test(`${width}px でも詰める`, async ({ page }) => {
      test.skip(page.viewportSize().width !== 1440, viewportSkipReason("1440 の組でだけ回す"));
      await page.setViewportSize({ width, height: 800 });
      await check(page);
    });
  }
});
