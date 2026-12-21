// PC（1200px 以上）のレース詳細の直前情報・今節・基本・結果の各タブで、見えている字を 13px 未満にしない。
// 注・補足として読む字（.drt-sub・.rbi-avg-runs・左の面の .race-entrants__k・結果の .rr-pop）は注の段（14px）。
// 字の段は src/styles/design-tokens.css（オーナー承認 2026-12-09）。SVG の字は viewBox の縮みを掛けた描画の大きさで測る
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

const PATH = "/race/2026-09-29-16-12";
const PANEL = ".race-tabs-panel";
// [タブ, 描き終わりの印（図があるタブは図の字。基本は左の面の勝率）]
const TABS = [
  ["beforeInfo", `${PANEL} .drt-table`],
  ["meet", `${PANEL} .trc-svg text`],
  ["basic", ".race-entrants__k"],
  ["result", `${PANEL} .rr-pop`],
];
// 注の段（14px）にする要素。タブごとに画面に出る物だけ測る
const NOTES = [".drt-sub", ".rbi-avg-runs", ".race-entrants__k", ".rr-pop", ".race-nav-card__venue-pill"];

/** 自分の文字を持つ見えている要素と SVG の text の、描画の字の大きさ（px）が 13 未満の物を返す */
const smallTexts = (page, scope) =>
  page.locator(scope).first().evaluate((root) => {
    const out = [];
    for (const el of root.querySelectorAll("*")) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (getComputedStyle(el).visibility === "hidden") continue;
      let size = parseFloat(getComputedStyle(el).fontSize);
      if (el instanceof SVGElement && el.getScreenCTM) {
        const m = el.getScreenCTM();
        if (m) size *= Math.hypot(m.a, m.b);
      }
      if (size < 12.95) {
        const cls = String(el.getAttribute("class") || "").split(/\s+/)[0];
        out.push(`${el.tagName.toLowerCase()}.${cls} "${el.textContent.trim().slice(0, 12)}" ${Math.round(size * 10) / 10}px`);
      }
    }
    return out;
  });

const shownSizes = (page, selector) =>
  page.locator(selector).evaluateAll((els) =>
    els
      .filter((el) => el.getBoundingClientRect().width > 0)
      .map((el) => Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10),
  );

test.describe("レイアウト: PC のレース詳細の各タブの小さい字", () => {
  for (const [tab, ready] of TABS) {
    test(`${tab} タブは見えている字が 13px 以上、注の字は 14px 以上`, async ({ page }) => {
      test.slow();
      test.skip(page.viewportSize().width < 1200, viewportSkipReason("1200px 以上だけの字の段"));
      await page.goto(`${PATH}?tab=${tab}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator(ready).first()).toBeAttached({ timeout: 60000 });
      // 図は遅れて描く。読み込み中の図が消え、字が落ち着くまで待つ
      await page.waitForTimeout(2500);

      expect(await smallTexts(page, PANEL), `${tab} の 13px 未満の字`).toEqual([]);
      const notes = [];
      for (const sel of NOTES) {
        const sizes = await shownSizes(page, sel);
        if (sizes.length && Math.min(...sizes) < 14) notes.push(`${sel} ${Math.min(...sizes)}px`);
      }
      expect(notes, `${tab} の注の字は 14px 以上`).toEqual([]);
    });
  }
});
