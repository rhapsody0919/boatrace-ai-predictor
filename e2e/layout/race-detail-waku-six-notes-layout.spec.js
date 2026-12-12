// 枠別情報の6艇表の注の置き場（RaceWakuInfoTabPc.css・RaceWakuInfoTabBody.jsx）。
// 1200px 以上は表が画面に貼り付く箱の中で、注まで入れると箱の中だけ動く量が増える（1440x800 で中身 1000px・箱 718px）。
// 注は箱の外（2列の下）に出し、1199px 以下は今のまま表の下に置く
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

test.describe("レイアウト: 枠別情報の6艇表の注", () => {
  test("1200px 以上は注を貼り付く箱の外（2列の下）に出す", async ({ page }) => {
    test.skip(
      page.viewportSize().width < 1200,
      viewportSkipReason("1200px 以上だけの置き場（1199px 以下は下の試験）"),
    );
    await openWaku(page);
    await expect(
      page.locator(".rwit-top > .six-boat-course .six-boat-course-notes"),
      "箱の中に注を置かない",
    ).toHaveCount(0);
    const notes = page.locator(".rwit-six-notes .six-boat-course-notes p");
    await expect(notes).toHaveCount(2);
    await expect(notes.first()).toBeVisible();
    // 注は2列の下で、左の列の幅に収まる
    const pos = await page.evaluate(() => {
      const top = document.querySelector(".rwit-top").getBoundingClientRect();
      const box = document.querySelector(".rwit-top > .six-boat-course").getBoundingClientRect();
      const n = document.querySelector(".rwit-six-notes").getBoundingClientRect();
      return { topBottom: top.bottom, notesTop: n.top, notesRight: n.right, boxRight: box.right };
    });
    expect(pos.notesTop, "注は2列の下").toBeGreaterThanOrEqual(pos.topBottom - 1);
    expect(pos.notesRight, "注は左の列の幅").toBeLessThanOrEqual(pos.boxRight + 1);
    // 箱の外へ出しても、表の説明の文と同じ注の字のまま（本文の字にしない）
    const sizes = await page.evaluate(() => ({
      note: getComputedStyle(document.querySelector(".rwit-six-notes p")).fontSize,
      sub: getComputedStyle(document.querySelector(".rwit-top > .six-boat-course > p")).fontSize,
    }));
    expect(sizes.note, "注の字").toBe(sizes.sub);
  });

  test("1199px 以下は今のまま表の下に注を置く", async ({ page }) => {
    test.skip(
      page.viewportSize().width >= 1200,
      viewportSkipReason("1199px 以下だけの置き場"),
    );
    await openWaku(page);
    await expect(page.locator(".six-boat-course .six-boat-course-notes p")).toHaveCount(2);
    await expect(page.locator(".rwit-six-notes")).toHaveCount(0);
  });
});
