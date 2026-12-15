import { test, expect } from "./fixtures.js";
import { settled } from "./settled.js";

// 1200px のレース詳細で、タブの外の頭まわりと出走表データの字が PC の字の段（注 13px・本文 15px）にそろい、6艇の列が狭まりすぎないことを守る。
// 2026-12-09 オーナー承認の案1: 出走表データ・枠番別傾向の大きさの指定（15px・行見出し 14px）を 1280px から 1200px に下げ、
// 頭（グレード・節の日）・出走6艇の見出し・タブの副の札（「類似レース」）・表の注を 13px、タブの主の札を 15px にした。
// 1艇の列の下限 141px の根拠: 案1を当てた 1200px の実測が 141.7px（録画 e2e-recording-20261205-1815、このレース）。
// 1280px の 150px の線（e2e/race-tab-width.spec.js）は列が 1200px で止まる幅の線で、1200px（列 1152px）には当てない。
// 下限を今の実測より下げない。行見出しの字をさらに上げる等でこれを割るなら、字か列の配分を見直す
const RACE = "/race/2026-09-29-16-12"; // 児島 12R G1 ドリーム戦（グレード・節の日・「類似レース」の札が出る）
const MIN_BOAT_COL = 141;

test("1200px: 頭まわり・タブの札・表の注は 13px 以上、6艇の1艇の列は 141px 以上（2026-12-09 案1）", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto(`${RACE}?tab=basic`);
  const heads = page.locator(".drt-table .drt-boat-th");
  await expect(heads).toHaveCount(6, { timeout: 30000 });

  const m = await settled(() =>
    page.evaluate(() => {
      const px = (sel) =>
        [...document.querySelectorAll(sel)].map((el) => parseFloat(getComputedStyle(el).fontSize));
      const ths = [...document.querySelectorAll(".drt-table .drt-boat-th")];
      const wrapper = document.querySelector(".drt-table-wrapper");
      if (ths.length !== 6 || !wrapper) return null;
      return {
        widths: ths.map((el) => el.getBoundingClientRect().width),
        overflow: wrapper.scrollWidth - wrapper.clientWidth,
        note: {
          grade: px(".race-detail-grade"),
          entrantsTitle: px(".race-entrants__title"),
          tabSub: px(".race-tabs-btn-sub"),
          drtLabelNote: px(".drt-label-note"),
          drtSub: px(".drt-sub"),
        },
        tabMain: px(".race-tabs-btn"),
        drtLabel: px(".drt-label-cell"),
      };
    }),
  );
  expect(m, "6艇の表がある").not.toBeNull();

  for (const [name, sizes] of Object.entries(m.note)) {
    expect(sizes.length, `${name} がある`).toBeGreaterThan(0);
    for (const s of sizes) expect(s, `${name} の字`).toBeGreaterThanOrEqual(13);
  }
  for (const s of m.tabMain) expect(s, "タブの主の札").toBeGreaterThanOrEqual(15);
  for (const s of m.drtLabel) expect(s, "出走表データの行見出し").toBeGreaterThanOrEqual(14);

  for (const w of m.widths) expect(w, "1艇の列").toBeGreaterThanOrEqual(MIN_BOAT_COL);
  expect(m.overflow, "表の横のはみ出し").toBeLessThanOrEqual(1);

  // 枠番別傾向の表の注は会場タブ（2026-12-15 に基本情報から移した）。13px 以上は同じ
  await page.locator('.race-tabs-btn[data-tab-id="venue"]').click();
  const vtpNote = page.locator(".vtp-note");
  await expect(vtpNote.first()).toBeVisible({ timeout: 30000 });
  const vtpSizes = await vtpNote.evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
  expect(vtpSizes.length, "vtpNote がある").toBeGreaterThan(0);
  for (const s of vtpSizes) expect(s, "vtpNote の字").toBeGreaterThanOrEqual(13);
});
