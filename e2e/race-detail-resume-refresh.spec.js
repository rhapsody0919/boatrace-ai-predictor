import { test, expect } from "./fixtures.js";

// レース詳細を開いたまま別のアプリから戻った時、当日のレースは出走表と結果を取り直す。
// 時計は31分進める（ブラウザの置き場の当日の時間がどちらの長さでも切れる）
const DATE = "2026-10-26";
const LATER = 31 * 60 * 1000;
const FAILED =
  "一部を最新に更新できませんでした。前に取得した値を表示しています。";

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
  await expect(alert).toContainText(FAILED);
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

test("オッズの取り直しに失敗したら、前の表と欠場を残して上の1行だけを出す", async ({
  page,
}) => {
  await setup(page);
  let down = false;
  const reply = (json) => (route) =>
    down
      ? route.fulfill({ status: 500, json: { message: "test" } })
      : route.fulfill({ json });
  await page.route(
    "**/rest/v1/race_odds?*",
    reply([
      {
        captured_at: `${DATE}T00:50:00+00:00`,
        trifecta_all: { "1-2-3": 12.3, "1-3-4": 23.4, "3-1-4": 34.5 },
        exacta_all: { "1-2": 5.6 },
        odds_win_1: 1.5,
      },
    ]),
  );
  await page.route(
    "**/rest/v1/exhibition_data?*",
    reply(
      [1, 2, 3, 4, 5, 6].map((boat_number) => ({
        boat_number,
        exhibition_time: boat_number === 2 ? null : 6.8,
        is_absent: boat_number === 2,
      })),
    ),
  );
  await page.locator(".race-tabs-btn", { hasText: "オッズ" }).click();
  const odds = page.locator(".race-odds-list-tab");
  await expect(odds).toContainText("23.4");
  // 欠場の2号艇は買い目に出ない
  await expect(odds).not.toContainText("テスト選手2");
  const before = await odds.innerText();
  down = true;
  await page.clock.fastForward(LATER);
  await leaveAndReturn(page);
  await expect(page.locator(".race-tabs > .inline-fetch-error")).toContainText(
    FAILED,
  );
  await page.clock.runFor(5_000);
  await expect(page.locator(".inline-fetch-error")).toHaveCount(1);
  expect(await odds.innerText()).toBe(before);
});

test("取り直しの間に別の日のレースへ移ったら、前の日の応答は捨てる", async ({
  page,
}) => {
  await setup(page);
  const next = "2026-10-27";
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const kiryu = {
    ...race(next, null),
    raceId: `${next}-01-01`,
    venueCode: 1,
    venue: "桐生",
    entries: race(next, null).entries.map((e) => ({
      ...e,
      name: `次日選手${e.number}`,
    })),
  };
  await page.route("**/api/predictions/**", async (route) => {
    if (route.request().url().includes(next))
      return route.fulfill({ json: { races: [kiryu] } });
    await held;
    return route.fulfill({ json: { races: [race(DATE, null)] } });
  });
  await page.clock.fastForward(LATER);
  const sent = page.waitForRequest("**/api/predictions/**");
  await leaveAndReturn(page);
  await sent;
  // 次の日の全部の版まで届いてから、前の日の応答を返す（先に返すと次の日の版で上書きされて見えない）
  const full = page.waitForResponse((r) => r.url().endsWith(next));
  await page.evaluate((path) => {
    history.pushState({}, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, `/race/${kiryu.raceId}`);
  await expect(page.getByText("次日選手1").first()).toBeVisible();
  await (await full).finished();
  await page.clock.runFor(1_000);
  const late = page.waitForResponse((r) => r.url().includes(DATE));
  release();
  await (await late).finished();
  // 「変わらない」の確かめは、描き直しを待つ実時間が要る
  await page.waitForTimeout(1_000);
  await expect(page.getByText("次日選手1").first()).toBeVisible();
});
