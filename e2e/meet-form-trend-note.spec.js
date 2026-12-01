// 直前情報タブ「今節の足の推移と着順」の注記（#3542 のファン評価 P2・P3、wording-editor 11/26）。
// 右端の数字の意味と、点を押せることを書き、縦軸の頭と重なる「上ほど速い」は書かない。走の記録は録画の物を使う
import { test, expect } from "./fixtures.js";

const RACE_PATH = "/race/2026-10-14-22-12?tab=beforeInfo&boat=3";

test.use({ viewport: { width: 390, height: 844 } });

test("今節の足の注記は右の数字の意味と点を押せることを書き、上ほど速いを書かない", async ({
  page,
}) => {
  test.slow();
  await page.goto(RACE_PATH, { waitUntil: "domcontentloaded" });
  const card = page.getByTestId("meet-form-trend");
  await expect(card.locator(".trc-svg")).toBeVisible({ timeout: 60000 });
  // 図の下は記号の凡例の1行だけ。読み方は見出しの「?」の中（plan.md §14、G1 束8 R-119）
  const note = card.locator(".rbi-chart-note");
  await expect(note).toContainText("点の数字＝着順");
  await expect(note).not.toContainText("このレースの値ではありません");
  await expect(note).not.toContainText("上ほど速い");
  // 右端の取り違えを防ぐのは、横軸の選んだ艇の最後の走の目盛りの下の「前走」。隣の目盛りに重ならない（390px）
  const prev = card.locator(".trc-tick-prev");
  await expect(prev).toHaveText("前走");
  const boxes = await card.locator("text.trc-tick").evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { l: r.left, r: r.right, t: r.top, b: r.bottom, prev: Boolean(el.querySelector(".trc-tick-prev")) };
    }),
  );
  const last = boxes.find((b) => b.prev);
  for (const b of boxes.filter((x) => !x.prev && x.t < last.b && x.b > last.t))
    expect(b.r <= last.l + 0.5 || b.l >= last.r - 0.5).toBe(true);
  await card.locator(".rbi-heading .term-hint__button").click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toContainText("このレースの値ではありません");
  await expect(pop).toContainText("点を押すと");
  await expect(pop).not.toContainText("上ほど速い");
});
