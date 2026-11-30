import { test, expect } from "./fixtures.js";

/**
 * /today の当日の全レースのイン崩れ注意度の欄（オーナー承認 2026-11-30、ADR-0070 の追記）。
 *   - 崩れやすい・堅めのレースを締切の早い順に、先頭6件を出し、残りは畳む（当日は「締切前の残り」と「締切済み」、過去日は「残り」）
 *   - 会場ごとの注意度別のレース数の表（会場コード順、計の行）と「何レース中何レース」
 *   - notes.inCaution が無い過去日は欄を出さない。形が不正なら欄の取得失敗を出す（「データなし」にしない）
 * DB に依存しないよう morning_digest_days・rows を差し替える（today-in-caution.spec.js と同じ形）。過去日なので締切済みは付かない。
 */

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-11-20";
const race = (venue, no, hhmm, pct, level, round = "other") => ({
  race_id: `${DATE}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
  venue_code: venue,
  race_number: no,
  start_time: `${hhmm}:00`,
  pct,
  n: 12000 + no,
  level,
  round,
});
const HIGH = [
  race(4, 1, "10:40", 60, "high"),
  race(2, 3, "11:10", 58, "high"),
  race(4, 3, "11:40", 62, "high"),
  race(2, 5, "12:10", 57, "high"),
  race(4, 5, "12:40", 59, "high"),
  race(2, 7, "13:10", 61, "high"),
  race(2, 12, "16:30", 63, "high", "yusho"),
];
const RACES = [
  ...HIGH,
  race(2, 1, "10:10", 30, "low"),
  race(4, 2, "11:00", 45, "mid"),
];
const notes = (extra = {}) => ({
  inCaution: {
    version: 1,
    through: "2026-11-19",
    basePct: 45,
    racesTotal: 10,
    counted: RACES.length,
    races: RACES,
    ...extra,
  },
});

async function openDigest(page, dayNotes) {
  await page.route("**/rest/v1/morning_digest_days*", (route) =>
    route.fulfill({
      json: {
        digest_date: DATE,
        generated_at: `${DATE}T00:00:00Z`,
        window_days: 362,
        flying_data_complete: true,
        suppressed_venues: [],
        notes: dayNotes,
      },
    }),
  );
  await page.route("**/rest/v1/morning_digest_rows*", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto(`/today?date=${DATE}`);
  await expect(page.getByTestId("morning-digest-notes")).toBeVisible({
    timeout: 30000,
  });
}

test("崩れやすいは締切の早い順に先頭6件、残りは畳む。会場の表は注意度別のレース数", async ({
  page,
}) => {
  await openDigest(page, notes());
  const box = page.getByTestId("today-in-caution");
  const high = box
    .locator(".digest-section")
    .filter({ hasText: "イン崩れ注意度が「崩れやすい」のレース" });
  await expect(high.locator(".digest-section__count")).toHaveText("7件");
  const shown = high.locator(":scope > .today-caution-races > li");
  await expect(shown).toHaveCount(6);
  await expect(shown.first()).toContainText("10:40");
  await expect(shown.first()).toContainText("全国の過去 12,001件");
  await expect(shown.first().locator(".in-caution-badge--high")).toHaveText(
    "!崩れやすい 60%",
  );
  const rest = high.locator(".today-caution-races__fold");
  await expect(rest.locator("summary")).toHaveText("残り 1件");
  await rest.locator("summary").click();
  await expect(rest).toContainText("優勝戦");
  await expect(high).not.toContainText("締切済み");

  const low = box
    .locator(".digest-section")
    .filter({ hasText: "イン崩れ注意度が「堅め」のレース" });
  await expect(low.locator(".today-caution-races > li")).toHaveCount(1);
  await expect(low).toContainText("今日の結果を保証するものではありません");

  const table = box.locator(".today-caution-venues");
  await expect(box).toContainText("注意度別のレース数（10レース中9レース）");
  await expect(table.locator("tbody th")).toHaveText(["戸田", "平和島"]);
  await expect(table.locator("tbody tr").first().locator("td")).toHaveText([
    "4",
    "0",
    "1",
  ]);
  await expect(table.locator("tfoot td")).toHaveText(["7", "1", "1"]);
});

test("notes.inCaution の無い過去日は欄を出さない", async ({ page }) => {
  await openDigest(page, {});
  await expect(page.getByTestId("today-in-caution")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("形が不正なら欄の取得失敗を出す（データなしにしない）", async ({ page }) => {
  await openDigest(page, notes({ counted: 99 }));
  await expect(page.getByTestId("today-in-caution")).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText(
    "本日のイン崩れ注意度を読み込めませんでした",
  );
});
