// 会場のレースカードのミニ出走表（.rcdt-table）は、1199px 以下で字を最小 11px にする（オーナー承認 2026-12-17）。
// 入りきらない幅では包みを横スクロールにし、先頭の列（行の名前）を貼り付けて「›」の手がかりを出す。
// 入る幅（1200px 以上は 13px）では今のまま横スクロールを出さない。layout の5つの幅（375・768・1024・1440・1920）で回る
import { test, expect } from "../fixtures.js";

/** 表の中で字を持つ要素の最小の字・包みと表とページの横の状態 */
const measure = (page) =>
  page.evaluate(() => {
    const wrap = document.querySelector(".race-card .rcdt-table-wrapper");
    const table = wrap.querySelector(".rcdt-table");
    const sizes = [...table.querySelectorAll("*")]
      .filter((el) =>
        [...el.childNodes].some(
          (n) => n.nodeType === 3 && n.textContent.trim() !== "",
        ),
      )
      .map((el) => parseFloat(getComputedStyle(el).fontSize));
    const scrollable = wrap.scrollWidth - wrap.clientWidth > 1;
    const lead = (sel) => {
      const cell = table.querySelector(sel);
      const s = getComputedStyle(cell);
      return { position: s.position, left: s.left };
    };
    const heads = [...table.querySelectorAll("thead tr:first-child th")];
    wrap.scrollLeft = wrap.scrollWidth;
    return {
      minFont: Math.min(...sizes),
      scrollable,
      overflowX: getComputedStyle(wrap).overflowX,
      leadHead: lead("thead tr:first-child th"),
      leadLabel: lead("tbody tr td.rcdt-label-cell"),
      hint: Boolean(wrap.closest(".hscroll-hint")),
      reachesLast:
        heads[heads.length - 1].getBoundingClientRect().right <=
        wrap.getBoundingClientRect().right + 0.5,
      pageOverflow:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    };
  });

test("会場のレースカード: ミニ出走表の字は1199px 以下で 11px 以上、入らない幅は先頭の列を貼って横に送れ、PC は今のまま", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const width = page.viewportSize().width;
  await page.goto("/races/2026-09-24/1", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".race-card .rcdt-table").first()).toBeVisible({
    timeout: 30000,
  });
  const check = async (when) => {
    const m = await measure(page);
    if (width >= 1200) {
      expect(m.minFont, `${when}: PC の字`).toBeGreaterThanOrEqual(12.95);
      expect(m.scrollable, `${when}: PC は横スクロールを出さない`).toBe(false);
    } else {
      expect(m.minFont, `${when}: 字`).toBeGreaterThanOrEqual(10.99);
      expect(m.pageOverflow, `${when}: ページの横のはみ出し`).toBeLessThanOrEqual(1);
      expect(m.reachesLast, `${when}: 横に送れば6号艇の列まで届く`).toBe(true);
      if (m.scrollable) {
        expect(m.overflowX, `${when}: 横に送れる`).toBe("auto");
        for (const k of ["leadHead", "leadLabel"]) {
          expect(m[k].position, `${when}: 先頭の列が貼り付く(${k})`).toBe("sticky");
          expect(m[k].left, `${when}: 先頭の列の left(${k})`).toBe("0px");
        }
        expect(m.hint, `${when}: 続きの手がかりの箱`).toBe(true);
      }
    }
  };
  await check("閉じた表");
  // 閉じた表（勝率・当地・モーターの3行）は、カードが画面いっぱいの幅（スマホ）では7列が入る。入る幅で送らせない
  if (width <= 480) {
    const closed = await measure(page);
    expect(closed.scrollable, "閉じた表は送らせない").toBe(false);
  }
  await page.locator(".race-card .rcdt-expand-btn").first().click();
  await expect(
    page.locator(".race-card tbody tr", { hasText: "勝率変化" }).first(),
  ).toBeVisible({ timeout: 30000 });
  await check("開いた表");
});
