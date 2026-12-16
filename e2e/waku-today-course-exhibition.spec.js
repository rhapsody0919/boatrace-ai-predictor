// 枠別情報タブの「このレースの想定進入」は、展示進入が出た後は艇番でなく展示進入のコースを使う（ご意見の調べ 12/15）。
// 展示の前は枠なり想定のまま。exhibition_data の整備の取得（select に exhibition_course を含むもの）だけを差し替える
import { test, expect } from "./fixtures.js";

const RACE = "2026-09-28-09-11";

const row = (boat, course) => ({
  boat_number: boat,
  exhibition_time: 6.7,
  tilt: -0.5,
  adjustment_weight: 0,
  propeller_change: null,
  parts_changed: null,
  today_weight: 52.0,
  prev_race_no: null,
  prev_entry_course: null,
  prev_start_timing: null,
  prev_finish_rank: null,
  exhibition_course: course,
  is_absent: false,
  updated_at: "2026-09-28T03:00:00Z",
});

async function open(page, rows) {
  await page.route("**/rest/v1/exhibition_data?*", (route) =>
    route.request().url().includes("exhibition_course")
      ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) })
      : route.fallback(),
  );
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/race/${RACE}?tab=waku`);
  await expect(page.locator(".rwit-today-course")).toBeVisible({ timeout: 30000 });
}

test("展示進入で1号艇が3コースに入ると、想定進入は3コース", async ({ page }) => {
  await open(page, [row(1, 3), row(2, 1), row(3, 2), row(4, 4), row(5, 5), row(6, 6)]);
  const line = page.locator(".rwit-today-line").first();
  await expect(line.locator(".rwit-today-course")).toHaveText("このレースの想定進入：3コース");
  await expect(line.locator(".rwit-today-assumption")).toHaveText("※展示進入のコース");
});

test("展示の前（展示進入の値が無い）は、艇番どおりの枠なり想定のまま", async ({ page }) => {
  await open(page, [1, 2, 3, 4, 5, 6].map((b) => row(b, null)));
  const line = page.locator(".rwit-today-line").first();
  await expect(line.locator(".rwit-today-course")).toHaveText("このレースの想定進入：1コース");
  await expect(line.locator(".rwit-today-assumption")).toHaveText("※枠なり進入時");
});
