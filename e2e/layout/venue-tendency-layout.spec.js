// 会場の枠番別傾向の表（束14）: 「N件中」の行と、同数の1位の名前を全部並べた行が、スマホ幅（320・375px）でも
// 6列に収まり、横に溢れないこと。件数・並びはデータで変わるので、同数の1位・短い母数・長い技の名を差し替えて見る
// （component-reuse.md「件数がデータで変わるグリッド」）。オーナーのまとめC の承認（2026-12-02）
import { test, expect } from "../fixtures.js";
import { viewportSkipReason } from "../viewport-skip.js";
import { openFixedRaceBasicTab } from "../smoke/helpers.js";

const row = (boat, technique, count, total) => ({
  venue_code: "02",
  boat_number: boat,
  winning_technique: technique,
  losing_technique: technique,
  count_90days: count,
  total_races: total,
  total_losses_90days: total,
  percentage: (count / total) * 100,
  last_updated: "2026-12-01",
});

// 1号艇は母数が大きい逃げ、5号艇は母数21、6号艇は母数11で同数の1位（まくり・まくり差し）
const WINNING = [
  row(1, "逃げ", 289, 303),
  row(2, "差し", 22, 50),
  row(3, "まくり差し", 21, 41),
  row(4, "まくり", 26, 42),
  row(5, "まくり差し", 12, 21),
  row(6, "まくり", 4, 11),
  row(6, "まくり差し", 4, 11),
  row(6, "差し", 3, 11),
];

test("レイアウト: 枠番別傾向の「N件中」と同数の1位は 320・375px の6列に収まる（束14）", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "layout-mobile",
    viewportSkipReason("スマホ幅（320・375px）だけの指定"),
  );
  await page.route("**/rest/v1/winning_technique_stats*", (route) =>
    route.fulfill({ json: WINNING }),
  );
  await page.route("**/rest/v1/losing_technique_stats*", (route) =>
    route.fulfill({ json: WINNING.map((r) => ({ ...r, losing_technique: r.winning_technique })) }),
  );
  await openFixedRaceBasicTab(page);
  // 枠番別傾向は会場タブ（2026-12-15 に基本情報から移した）
  await page.locator('.race-tabs-btn[data-tab-id="venue"]').click();
  const panel = page.locator(".venue-tendency-panel");
  await expect(panel.locator(".vtp-n").first()).toBeVisible({ timeout: 30000 });
  // 同数の1位の行が描かれている（差し替えた値が届いた）
  await expect(panel.locator(".vtp-main.is-tie").first()).toBeVisible();
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const m = await page.evaluate(() => {
      const wrapper = document.querySelector(".vtp-table-wrapper");
      const cells = [...document.querySelectorAll(".vtp-table td.vtp-cell")];
      return {
        wrapperOverflow: wrapper.scrollWidth - wrapper.clientWidth,
        pageOverflow:
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
        // 中身（.vtp-value）が自分のセルの右・左からはみ出した量の最大
        cellOverflow: Math.max(
          ...cells.map((td) => {
            const v = td.querySelector(".vtp-value");
            if (!v) return 0;
            const a = td.getBoundingClientRect();
            const b = v.getBoundingClientRect();
            return Math.max(b.right - a.right, a.left - b.left, 0);
          }),
        ),
        // 「N件中」と名前が語の途中で折れていない（高さが1行の1.5倍以内）
        wrapped: [...document.querySelectorAll(".vtp-total, .vtp-name")].filter((e) => {
          // 同数の1位のセル（.is-tie）の名前と「N件中」は必ず1行。単独の1位の「まくり差し」だけは
          // 「まくり」「差し」の間（ZWSP）で折れてよい
          if (e.textContent.includes("\u200b") && !e.closest(".is-tie")) return false;
          const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.3;
          return e.getBoundingClientRect().height > lh * 1.5;
        }).length,
        columns: document.querySelectorAll(".vtp-table thead th.vtp-boat-th").length,
      };
    });
    expect(m.wrapped, `${width}px: 「N件中」・名前（まくり差し以外）が折れた数`).toBe(0);
    expect(m.columns, `${width}px: 艇の列`).toBe(6);
    expect(m.wrapperOverflow, `${width}px: 表の横スクロール`).toBeLessThanOrEqual(1);
    expect(m.pageOverflow, `${width}px: ページの横スクロール`).toBeLessThanOrEqual(1);
    expect(m.cellOverflow, `${width}px: セルの中身のはみ出し`).toBeLessThanOrEqual(1);
  }
});
