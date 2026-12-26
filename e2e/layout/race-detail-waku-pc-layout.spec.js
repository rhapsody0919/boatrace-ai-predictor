// 枠別情報タブの PC の並び（オーナー承認 2026-11-25、src/components/race/RaceWakuInfoTabPc.css）。
// 1200px 以上: 上は6艇表（左）と選んだ選手のコース別成績（右）の2列、下の段は逃げのカード1枚。
// 1199px 以下: 今の縦並びのまま（右の見出しは出さない）
// 下の段は、日本語の画面ではまくられ・差されと逃がし率の2枚を外して逃げのカード1枚の全幅（オーナー 2026-12-26）。
// 表の無い en・ko・zh-TW の3列は e2e/waku-lane-cards-en.spec.js が見る
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

const PATH = "/race/2026-09-27-02-11?tab=waku";
// 6艇表の直近3期は録画に無いので、e2e/race-detail-six-boat-course.spec.js と同じ形で差し替える
const TERMS = [
  ["2024-11-01", "2025-04-30"],
  ["2025-05-01", "2025-10-31"],
  ["2025-11-01", "2026-04-30"],
];

async function openWaku(page) {
  await page.route("**/rest/v1/racer_period_stats?*", (route) =>
    route.fulfill({
      json: TERMS.map(([calc_from, calc_to], i) => ({
        period_year: 2025 + (i > 0 ? 1 : 0),
        period_no: i === 1 ? 1 : 2,
        calc_from,
        calc_to,
        starts: 100,
        c1_entries: 30,
        c1_p1: 20,
        c1_p2: 5,
        c1_p3: 3,
      })),
    }),
  );
  await page.route("**/rest/v1/rpc/get_course_win_rate_baseline", (route) =>
    route.fulfill({
      json: {
        terms: TERMS.map(([calc_from, calc_to]) => ({ calc_from, calc_to })),
        national: { 1: { winRate: 55.2 } },
        venue: { from: "2025-12-01", to: "2026-09-26", byCourse: {} },
      },
    }),
  );
  await page.goto(PATH, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".six-boat-course tbody tr").first()).toBeVisible({
    timeout: 30000,
  });
  await expect(page.locator(".rwit-detail > .rwit-chip-row")).toBeVisible();
}

const boxOf = (page, selector) =>
  page.locator(selector).first().evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, bottom: r.bottom };
  });

test.describe("レイアウト: 枠別情報の PC の並び", () => {
  test("1200px 以上は上が左右2列・下が全幅で、横にはみ出さない", async ({
    page,
  }) => {
    test.skip(
      page.viewportSize().width < 1200,
      viewportSkipReason("1200px 以上だけの並び（1199px 以下は下の試験）"),
    );
    await openWaku(page);
    const left = await boxOf(page, ".rwit-top > .six-boat-course");
    const right = await boxOf(page, ".rwit-detail");
    expect(Math.abs(left.y - right.y), "左右の上端").toBeLessThan(2);
    expect(right.x, "右のカードは6艇表の右").toBeGreaterThan(left.x + left.w);
    await expect(page.locator(".rwit-detail-title")).toBeVisible();

    // 左の6艇表はヘッダーの下に留まり、画面に入りきらなければカードの中だけ動く。
    // 高さは右とそろえない（右を開くと左の下が空の枠になるため。オーナー承認 2026-11-25）
    const sticky = await page
      .locator(".rwit-top > .six-boat-course")
      .evaluate((e) => {
        const s = getComputedStyle(e);
        return { position: s.position, overflowY: s.overflowY, maxHeight: s.maxHeight };
      });
    expect(sticky.position, "左は画面に留まる").toBe("sticky");
    expect(sticky.overflowY, "左は中だけ動く").toBe("auto");
    expect(sticky.maxHeight, "左は画面の高さまで").not.toBe("none");
    await expect(page.locator(".rwit-top")).toHaveCSS("align-items", "start");

    // チップは 3×2（5＋1 の折れを出さない）
    const chipTops = await page
      .locator(".rwit-detail .rwit-boat-chip")
      .evaluateAll((es) => es.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(chipTops).size, "チップの行の数").toBe(2);

    // 下の段は逃げのカード1枚で全幅。棒は右の列（720px まで）に置き、伸ばしすぎない
    const nsc = await boxOf(page, ".rwit-lower .nsc-card");
    const split = await boxOf(page, ".rwit-lower > .race-split");
    expect(Math.abs(nsc.w - split.w), "逃げのカードは全幅").toBeLessThan(2);
    const rows = await boxOf(page, ".rwit-lower .nsc-rows");
    const title = await boxOf(page, ".rwit-lower .nsc-title");
    const rate = await boxOf(page, ".rwit-lower .nsc-rate");
    expect(nsc.x + nsc.w - (rate.x + rate.w), "棒の右を大きく空けない").toBeLessThan(40);
    expect(rows.x, "棒は見出しの右の列").toBeGreaterThan(title.x + 200);
    expect(rows.w, "棒の幅").toBeLessThanOrEqual(720);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, "横スクロール").toBe(0);
  });

  test("1199px 以下は縦に積み、右の見出しを出さない", async ({ page }) => {
    test.skip(
      page.viewportSize().width >= 1200,
      viewportSkipReason("1199px 以下だけの並び"),
    );
    await openWaku(page);
    await expect(page.locator(".rwit-detail-title")).toBeHidden();
    const table = await boxOf(page, ".rwit-top > .six-boat-course");
    const chips = await boxOf(page, ".rwit-detail > .rwit-chip-row");
    expect(chips.y, "チップは6艇表の下").toBeGreaterThanOrEqual(table.bottom - 1);
  });
});
