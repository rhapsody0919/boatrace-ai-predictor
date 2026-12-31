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
  // 返り値が表の形の RPC は、空の配列でなく形どおりの空で返す
  await page.route("**/rest/v1/rpc/get_course_win_rate_baseline*", (route) =>
    route.fulfill({ json: { terms: [], national: {}, venue: null } }),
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

// 直前情報の表と重い ST の集計を、戻る前後で差し替えられる形にする
async function setupBeforeInfo(page, server) {
  const boats = [1, 2, 3, 4, 5, 6];
  const rows = (make) =>
    boats.map((boat_number) => ({ boat_number, ...make(boat_number) }));
  const reads = { st: 0, done: 0 };
  await page.route("**/rest/v1/exhibition_data?*", (route) =>
    route.fulfill({
      json: server.exhibited
        ? rows((n) => ({
            exhibition_time: 6.8,
            is_absent: n === server.absent,
          }))
        : [],
    }),
  );
  await page.route("**/rest/v1/rpc/get_race_exhibition_trend*", (route) =>
    route.fulfill({
      json: rows(() => ({
        exhibition_time: server.exhibited ? 6.8 : null,
        avg_exhibition_time: 6.85,
      })),
    }),
  );
  await page.route(
    "**/rest/v1/rpc/get_race_st_predictability*",
    async (route) => {
      reads.st += 1;
      await server.hold;
      const ready = server.exhibited && server.stReady !== false;
      await route.fulfill({
        json: rows((n) => ({
          exhibition_st: ready ? (n === 2 ? 0.22 : 0.11) : null,
          exhibition_start_flag: null,
          avg_deviation: 0.05,
          sample_count: 10,
        })),
      });
      reads.done += 1;
    },
  );
  // 差し替える前に読んだ空の結果を持つ部品を残さないよう、開き直す
  await page.reload();
  await page.locator(".race-tabs-btn", { hasText: "直前情報" }).click();
  return reads;
}

// 出した読みが全部応えて、0.7秒増えなくなった時の本数。開き直す前の画面が出した読みも数に入ることがあるので、
// 本数は「落ち着いた本数からの差」で見る（時計は差し替えているので、待ちは実時間）
async function settled(page, reads) {
  let last = -1;
  await expect
    .poll(
      async () => {
        const still = reads.st === last && reads.done === reads.st;
        last = reads.st;
        return still;
      },
      { intervals: [700] },
    )
    .toBe(true);
  return reads.st;
}

// 戻って、展示の時間の取り直しが終わり、続く読みが落ち着くまで待つ
async function comeBack(page, reads) {
  const trend = page.waitForResponse((r) =>
    r.url().includes("get_race_exhibition_trend"),
  );
  await page.clock.fastForward(LATER);
  await leaveAndReturn(page);
  await (await trend).finished();
  return settled(page, reads);
}

const exStRow = (page) => page.locator("tr", { hasText: "展示ST" }).first();

test("展示の前に開いて戻ると展示STが出て、重い集計は1回だけ読み足す", async ({
  page,
}) => {
  await setup(page);
  const server = { exhibited: false };
  const reads = await setupBeforeInfo(page, server);
  await expect(exStRow(page)).toBeVisible();
  await expect(exStRow(page)).not.toContainText("0.11");
  const opened = await settled(page, reads);
  server.exhibited = true;
  expect(await comeBack(page, reads)).toBe(opened + 1);
  await expect(exStRow(page)).toContainText("0.11");
  // 展示STがあれば、次に戻っても読まない
  expect(await comeBack(page, reads)).toBe(opened + 1);
});

test("戻った時に欠場と分かった艇は、展示STを出さない", async ({ page }) => {
  await setup(page);
  const server = { exhibited: true, absent: null };
  const reads = await setupBeforeInfo(page, server);
  await expect(exStRow(page)).toContainText("0.22");
  const opened = await settled(page, reads);
  server.absent = 2;
  expect(await comeBack(page, reads)).toBe(opened);
  await expect(exStRow(page)).not.toContainText("0.22");
  await expect(exStRow(page)).toContainText("0.11");
});

test("戻った時に1号艇が欠場と分かったら、注意度のカードを隠す", async ({
  page,
}) => {
  await setup(page);
  let absent = false;
  const inCaution = {
    pct: 65,
    n: 34842,
    nonWin: 22634,
    level: "high",
    gapCents: -212,
    band: -5,
    round: "other",
    boat1WinRate: 4.81,
    topOtherBoat: 3,
    topOtherWinRate: 6.93,
    basePct: 45,
    absentBoats: [],
    lowSample: false,
    through: "2026-10-25",
    def: "gapband-r-v1",
  };
  await page.route("**/api/predictions/**", (route) =>
    route.fulfill({
      json: { races: [{ ...race(DATE, null), inCaution }] },
    }),
  );
  await page.route("**/rest/v1/exhibition_data?*", (route) =>
    route.fulfill({
      json: [{ boat_number: 1, exhibition_time: 6.8, is_absent: absent }],
    }),
  );
  // 置いた予測（注意度なし）を使い回さないように消して開く
  await page.evaluate(() => localStorage.clear());
  await page.goto(`/race/${DATE}-09-01?tab=aiPrediction&caution=1`);
  await expect(page.locator(".in-caution-card")).toBeVisible();
  absent = true;
  await page.clock.fastForward(LATER);
  await leaveAndReturn(page);
  await expect(page.locator(".in-caution-card")).toHaveCount(0);
  await expect(page.locator(".in-caution-empty")).toBeVisible();
});

// 展示の前に開いた画面。開いた時の読みの本数を返す
async function openBeforeExhibition(page) {
  await setup(page);
  const server = { exhibited: false };
  const reads = await setupBeforeInfo(page, server);
  await expect(exStRow(page)).toBeVisible();
  const opened = await settled(page, reads);
  server.exhibited = true;
  return { server, reads, opened };
}

test("展示STが届く前にもう一度行き来しても、届いた展示STを出す", async ({
  page,
}) => {
  const { server, reads, opened } = await openBeforeExhibition(page);
  let release;
  server.hold = new Promise((resolve) => {
    release = resolve;
  });
  await page.clock.fastForward(LATER);
  await leaveAndReturn(page);
  await expect.poll(() => reads.st).toBe(opened + 1);
  await leaveAndReturn(page);
  await page.clock.runFor(2_000);
  release();
  await expect(exStRow(page)).toContainText("0.11");
});

test("展示STがまだ空だったら、次に戻った時にもう一度読む", async ({ page }) => {
  const { server, reads, opened } = await openBeforeExhibition(page);
  server.stReady = false;
  expect(await comeBack(page, reads)).toBe(opened + 1);
  server.stReady = true;
  expect(await comeBack(page, reads)).toBe(opened + 2);
  await expect(exStRow(page)).toContainText("0.11");
});

test("展示STが届かないままでも、読み足しは3回まで", async ({ page }) => {
  const { server, reads, opened } = await openBeforeExhibition(page);
  server.stReady = false;
  const counts = [];
  for (let i = 0; i < 5; i += 1) counts.push(await comeBack(page, reads));
  expect(counts.map((n) => n - opened)).toEqual([1, 2, 3, 3, 3]);
});
