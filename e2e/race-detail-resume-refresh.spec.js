import { test, expect } from "./fixtures.js";

// レース詳細を開いたまま別のアプリから戻った時、当日のレースは出走表と結果を取り直す。
// 時計は31分進める（ブラウザの置き場の当日の時間がどちらの長さでも切れる）
const DATE = "2026-10-26";
const LATER = 31 * 60 * 1000;

const race = (date, result) => ({
  raceId: `${date}-09-01`,
  venueCode: 9,
  venue: "津",
  raceNumber: 1,
  startTime: "23:50",
  entries: [1, 2, 3, 4, 5, 6].map((number) => ({
    number,
    name: `テスト選手${number}`,
    grade: "B1",
    age: 30,
    winRate: 5,
    localWinRate: 5,
    motorNumber: number,
    motor2Rate: 35,
    boatNumber: number,
    boat2Rate: 35,
  })),
  predictions: null,
  exhibitionData: [],
  result,
});

async function setup(page, date = DATE) {
  const server = { count: 0, result: null, down: false };
  await page.clock.install({ time: new Date(`${DATE}T10:00:00+09:00`) });
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "rejected");
  });
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/rpc/get_predictions_by_date*", (route) =>
    route.fulfill({ status: 500, json: { message: "test" } }),
  );
  await page.route("**/api/analogy/**", (route) =>
    route.fulfill({ json: { status: "not_saved" } }),
  );
  await page.route("**/api/predictions/**", (route) => {
    server.count += 1;
    return server.down
      ? route.fulfill({ status: 500, json: { error: "test" } })
      : route.fulfill({ json: { races: [race(date, server.result)] } });
  });
  await page.goto(`/race/${date}-09-01`);
  await expect(page.locator(".race-tabs-btn").first()).toBeVisible();
  // 軽い版と全部の版の2本
  await expect.poll(() => server.count).toBe(2);
  return server;
}

// 別のアプリへ移って戻る
const leaveAndReturn = (page) =>
  page.evaluate(() => {
    for (const value of ["hidden", "visible"]) {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => value,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }
  });

const FINISHED = { rank1: 1, rank2: 2, rank3: 3 };

test("戻ると当日のレースを取り直し、開いているタブは変えない", async ({
  page,
}) => {
  const server = await setup(page);
  const tab = page.locator(".race-tabs-btn", { hasText: "枠別" });
  await tab.click();
  server.result = FINISHED;
  await page.clock.fastForward(LATER);
  await leaveAndReturn(page);
  await expect.poll(() => server.count).toBe(3);
  await expect(
    page.locator(".race-tabs-btn", { hasText: "結果" }),
  ).toBeVisible();
  await expect(tab).toHaveAttribute("aria-selected", "true");
});

test("取り直しに失敗したら前の表示を残して失敗を出し、再試行で消える", async ({
  page,
}) => {
  const server = await setup(page);
  server.down = true;
  await page.clock.fastForward(LATER);
  await leaveAndReturn(page);
  const alert = page.locator(".race-tabs .inline-fetch-error").first();
  await expect(alert).toBeVisible();
  await expect(page.locator(".race-tabs-btn").first()).toBeVisible();
  server.down = false;
  await alert.getByRole("button").click();
  await expect(alert).toHaveCount(0);
});

test("置いてすぐ（60秒以内）戻っても取り直さない", async ({ page }) => {
  const server = await setup(page);
  await page.clock.runFor(20_000);
  await leaveAndReturn(page);
  await page.clock.runFor(5_000);
  expect(server.count).toBe(2);
});

test("過去のレースは戻っても取り直さない", async ({ page }) => {
  const server = await setup(page, "2026-10-20");
  await page.clock.fastForward(LATER);
  await leaveAndReturn(page);
  await page.clock.runFor(5_000);
  expect(server.count).toBe(2);
});

test("進入・展示とオッズは読み直し、過去走の集計は読み直さない", async ({
  page,
}) => {
  const hits = {};
  page.on("request", (request) => {
    const name = new URL(request.url()).pathname.match(
      /\/rest\/v1\/(?:rpc\/)?(\w+)$/,
    )?.[1];
    if (name) hits[name] = (hits[name] ?? 0) + 1;
  });
  await setup(page);
  await page.locator(".race-tabs-btn", { hasText: "オッズ" }).click();
  await expect.poll(() => hits.race_odds).toBeGreaterThan(0);
  await expect.poll(() => hits.get_race_exhibition_trend).toBeGreaterThan(0);
  await expect.poll(() => hits.get_race_return_rate).toBeGreaterThan(0);
  const before = { ...hits };
  await page.clock.fastForward(LATER);
  await leaveAndReturn(page);
  await expect.poll(() => hits.race_odds).toBeGreaterThan(before.race_odds);
  await expect
    .poll(() => hits.get_race_exhibition_trend)
    .toBeGreaterThan(before.get_race_exhibition_trend);
  await page.clock.runFor(5_000);
  expect(hits.get_race_return_rate).toBe(before.get_race_return_rate);
});
