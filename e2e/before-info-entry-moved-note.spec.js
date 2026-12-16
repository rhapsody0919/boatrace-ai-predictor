// 直前情報タブ: 展示進入が枠なりでないとき、表の下に補足と見方の記事へのリンクを出す（ご意見 2026-12-15）。枠なりなら出さない。
// exhibition_data の整備の取得（select に exhibition_course を含むもの）だけを差し替える
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-21-05-12";
const row = (b, c) => ({
  boat_number: b,
  exhibition_time: 6.7,
  tilt: -0.5,
  adjustment_weight: 0,
  propeller_change: null,
  parts_changed: null,
  today_weight: 52,
  prev_race_no: null,
  prev_entry_course: null,
  prev_start_timing: null,
  prev_finish_rank: null,
  exhibition_course: c,
  is_absent: false,
  updated_at: "2026-09-21T07:12:56Z",
});

async function open(page, courses) {
  await page.route("**/rest/v1/exhibition_data?*", (r) =>
    r.request().url().includes("exhibition_course")
      ? r.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(courses.map((c, i) => row(i + 1, c))),
        })
      : r.fallback(),
  );
  await page.goto(RACE);
  await page.click('[role="tab"]:has-text("直前情報")');
  await expect(page.locator(".race-before-info-tab")).toBeVisible({ timeout: 30000 });
  await expect(page.locator('[data-testid="exhibition-course"]').first()).toBeVisible({ timeout: 30000 });
}

test("5号艇が6コース・6号艇が5コースに入ると、補足と記事へのリンクが出る @blog", async ({ page }) => {
  await open(page, [1, 2, 3, 4, 6, 5]);
  const note = page.locator('[data-testid="rbi-entry-moved-note"]');
  await expect(note).toContainText("展示で進入が変わった艇があります");
  await expect(note.locator("a")).toHaveAttribute("href", "/blog/course-prediction-tips");
});

test("全艇が枠なりなら補足は出ない", async ({ page }) => {
  await open(page, [1, 2, 3, 4, 5, 6]);
  await expect(page.locator('[data-testid="rbi-entry-moved-note"]')).toHaveCount(0);
});
