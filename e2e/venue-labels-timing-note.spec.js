import { test, expect } from "./fixtures.js";

/**
 * 会場ページの一覧の頭に「札は締切の約60分前から出る」を、60分より先のレースが残る間だけ1つ書く
 * （札の無いレースを「進入固定ではない」と読まれないため）。開いた時点で決め、読んでいる途中で消さない。
 * レースは 1R 10:30〜12R 16:00（30分おき）
 */
const DATE = "2026-09-28";
const VENUE = 13;
const startOf = (n) => {
  const m = 10 * 60 + n * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
const idOf = (n) => `${DATE}-${VENUE}-${String(n).padStart(2, "0")}`;

async function open(page, at, { path = `/venue/${VENUE}`, day = DATE, width = 375, cancelled = false, labels = [] } = {}) {
  const races = Array.from({ length: 12 }, (_, i) => i + 1).map((n) => ({
    raceId: idOf(n),
    venueCode: VENUE,
    raceNumber: n,
    startTime: startOf(n),
    raceStage: "準優進入固定戦",
    cancellationStatus: cancelled ? "confirmed" : null,
    entries: [],
    predictions: {},
    exhibitionData: [],
    result: null,
  }));
  await page.setViewportSize({ width, height: 812 });
  await page.clock.setFixedTime(new Date(`${day}T${at}:00+09:00`));
  await page.route("**/api/predictions/**", (r) =>
    r.fulfill({ json: { generatedAt: `${DATE}T00:00:00Z`, updatedAt: `${DATE}T00:00:00Z`, races } }),
  );
  await page.route(/\/rest\/v1\/race_conditions\?.*race_labels/, (r) => r.fulfill({ json: labels }));
  await page.goto(path);
  await expect(page.locator(".race-grid > .race-card")).toHaveCount(12, { timeout: 25000 });
}
const note = (page) => page.getByTestId("venue-labels-timing");

test("60分より先のレースが残る間は1つだけ書き、レースごとには書かない", async ({ page }) => {
  await open(page, "14:59");
  await expect(note(page)).toHaveText("「進入固定」「安定板使用」の札は、締切の約60分前から出ます。");
  // レースごとには書かない（昼の置き場は venue-labels-note-by-marker.spec.js）
  await expect(page.locator(".race-grid > .race-card").getByText("約60分前")).toHaveCount(0);
});

test("最後のレースまで60分を切ったら書かない", async ({ page }) => {
  await open(page, "15:00");
  await expect(note(page)).toHaveCount(0);
});

test("開いたまま60分を切っても消さず、一覧を動かさない", async ({ page }) => {
  await open(page, "14:59");
  await expect(note(page)).toBeVisible();
  await page.clock.setFixedTime(new Date(`${DATE}T15:30:00+09:00`));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(500);
  await expect(note(page)).toBeVisible();
});

test("全レース中止の日は書かない", async ({ page }) => {
  await open(page, "09:00", { cancelled: true });
  await expect(note(page)).toHaveCount(0);
});

test("過去の日の一覧には書かず、先の日の一覧には書く", async ({ page }) => {
  const path = `/races/${DATE}/${VENUE}`;
  await open(page, "09:00", { path, day: "2026-09-29" });
  await expect(note(page)).toHaveCount(0);
  await open(page, "20:00", { path, day: "2026-09-27" });
  await expect(note(page)).toBeVisible();
});

for (const [lang, name] of [["/en", "Fixed courses"], ["/ko", "진입 고정"], ["/zh-TW", "進場固定"]]) {
  test(`${lang} は札と同じ呼び名で書き、横にはみ出さない`, async ({ page }) => {
    await open(page, "09:00", { path: `${lang}/venue/${VENUE}` });
    await expect(note(page)).toContainText(name);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

for (const width of [1200, 1440]) {
  test(`${width}px: 7字の種別に札が2枚でも、締切はR番号と同じ段に残る`, async ({ page }) => {
    await open(page, "09:00", { width, labels: [{ race_id: idOf(12), race_labels: ["進入固定", "安定板使用"] }] });
    const card = page.locator(".race-grid > .race-card").nth(11);
    await expect(card.locator("[data-testid^='race-label-']")).toHaveCount(2);
    // 上のカードの読み込みで塊ごと動くので、3つの位置を同じ瞬間に測る
    const [number, info, labels] = await card.evaluate((c) =>
      [".race-number", ".race-info", ".venue-race-block__labels"].map((q) => {
        const { y, height } = c.querySelector(q).getBoundingClientRect();
        return { y, height };
      }),
    );
    expect(info.y).toBeLessThan(number.y + number.height);
    expect(labels.y).toBeGreaterThanOrEqual(number.y + number.height);
  });
}
