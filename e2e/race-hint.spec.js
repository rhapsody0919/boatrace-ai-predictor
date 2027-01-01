import { test, expect, fetchRecorded } from "./fixtures.js";

// 出走6艇の下の「龍神ヒント」（BOA-1814）。結果の出ていないレースだけに出し、押すと値の内訳が開く。
// 録画のレースは確定済みなので、結果を外して確定前にする。1号艇の F の数は race_entries を差し替える
const RACE = "/race/2026-09-22-02-05";
const ENTRIES = "**/rest/v1/race_entries?*f_count*";

const rows = [1, 2, 3, 4, 5, 6].map((boat_number) => ({
  race_id: "2026-09-22-02-05",
  boat_number,
  win_rate: 5,
  local_win_rate: 5,
  global_2rate: 40,
  local_2rate: 40,
  global_3rate: 55,
  local_3rate: 55,
  f_count: boat_number === 1 ? 1 : 0,
  l_count: 0,
}));

async function open(page, { finished = false } = {}) {
  if (!finished)
    await page.route("**/api/predictions/**", async (route) => {
      const json = await (await fetchRecorded(route)).json();
      for (const race of json.races) race.result = null;
      await route.fulfill({ json });
    });
  await page.route("**/rest/v1/venue_motor_start_dates?*", (route) =>
    route.fulfill({ json: [{ start_date: "2026-04-01" }] }),
  );
  await page.route(ENTRIES, (route) => route.fulfill({ json: rows }));
  await page.goto(RACE);
  await expect(
    page.getByTestId("race-entrants").locator(".race-entrants__item"),
  ).toHaveCount(6, { timeout: 25000 });
}

for (const width of [375, 1440]) {
  test(`${width}px: 1号艇がF持ちの確定前のレースは、一言・値・棒・断りを出し、押すと内訳が開く`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const hint = page.getByTestId("race-hint");
    await expect(hint.getByRole("heading", { name: "龍神ヒント" })).toBeVisible(
      { timeout: 25000 },
    );
    await expect(hint).toContainText("F持ち");
    await expect(hint).toContainText("結果を保証するものではありません");
    await expect(hint.getByRole("img").first()).toHaveAttribute(
      "aria-label",
      /(1着率|誰かが1着) [0-9.]+%、/,
    );
    await expect(hint.locator(".term-hint__button").first()).toBeAttached();
    const detail = hint.locator(".race-hint__detail");
    const head = hint.locator("button.race-hint__head").first();
    await head.click();
    await expect(head).toHaveAttribute("aria-expanded", "true");
    await expect(detail.locator(".term-hint__button")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await head.click();
    await expect(detail).toHaveCount(0);
  });
}

test("欄はタブの帯の下にあり、基本情報のタブの時だけ出す。開いた形は戻っても残る", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  const hint = page.getByTestId("race-hint");
  const head = hint.locator("button.race-hint__head").first();
  await head.click();
  const top = async (locator) => (await locator.boundingBox()).y;
  expect(await top(hint)).toBeGreaterThan(
    await top(page.locator(".race-tabs-bar")),
  );
  await page.locator('.race-tabs-btn[data-tab-id="motor"]').click();
  await expect(hint).toBeHidden();
  await page.locator('.race-tabs-btn[data-tab-id="basic"]').click();
  await expect(head).toHaveAttribute("aria-expanded", "true");
});

test("結果の出たレースには出さない", async ({ page }) => {
  await open(page, { finished: true });
  await expect(page.getByTestId("race-hint")).toHaveCount(0);
});

// 本人の行と負けた時の内訳は、集計の条件を決め打ちにする。録画に無い DB の読みは空で返し、値は下で渡す
const COURSE = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].flatMap((c) => [
    [`c${c}_entries`, 30],
    [`c${c}_p1`, c === 1 ? 29 : 3],
  ]),
);
const PERIODS = [
  ["2026-05-01", "2026-10-31"],
  ["2025-11-01", "2026-04-30"],
  ["2025-05-01", "2025-10-31"],
].map(([calc_from, calc_to], i) => ({
  period_year: 2026 - Math.floor(i / 2),
  period_no: i === 1 ? 1 : 2,
  starts: 180,
  calc_from,
  calc_to,
  ...COURSE,
}));

// 期別成績の期の終わりを静的な集計の期とそろえるため、録画のレースを期の後の日付に読み替える
async function openLater(page, periods, override) {
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/racer_period_stats?*", (route) =>
    route.fulfill({ json: periods }),
  );
  await page.route("**/rest/v1/rpc/get_course_win_rate_baseline*", (route) =>
    route.fulfill({ json: { terms: [], national: {}, venue: null } }),
  );
  await page.route("**/rest/v1/venue_motor_start_dates?*", (route) =>
    route.fulfill({ json: [{ start_date: "2026-11-01" }] }),
  );
  await page.route("**/api/predictions/2026-11-05*", async (route) => {
    const url = route.request().url().replace("2026-11-05", "2026-09-22");
    const res = await fetchRecorded(route, { url });
    const json = JSON.parse(
      JSON.stringify(await res.json()).replaceAll("2026-09-22", "2026-11-05"),
    );
    for (const race of json.races) {
      race.result = null;
      if (race.weather) race.weather.windSpeed = 1;
    }
    await route.fulfill({ json });
  });
  await override?.();
  await page.goto(RACE.replace("2026-09-22", "2026-11-05"));
  if (!override)
    await expect(page.getByTestId("race-hint")).toBeVisible({ timeout: 25000 });
  return page.getByTestId("race-hint");
}

test("本人の行は走数を値の側に出し、足す物が無ければ開けない", async ({
  page,
}) => {
  const hint = await openLater(page, PERIODS);
  const card = hint
    .locator(".race-hint__card")
    .filter({ hasText: /コースが得意/ })
    .first();
  await expect(card).toContainText("（90走）");
  await expect(card.getByRole("button")).toHaveCount(0);
  await expect(hint.getByRole("alert")).toHaveCount(0);
});

test("①が負けた時の行は、艇ごとの5行と全部の勝ち方を行き来する", async ({
  page,
}) => {
  const hint = await openLater(page, []);
  await hint.getByRole("button", { name: /が負けた時は、/ }).click();
  const table = hint.locator(".race-hint__table");
  await expect(table.locator("tbody tr")).toHaveCount(5);
  await hint.getByRole("button", { name: /全部の勝ち方/ }).click();
  await expect(table.locator("thead")).toContainText("勝ち方");
  await expect(table.locator("tr.race-hint__named").first()).toBeVisible();
  await hint.getByRole("button", { name: /艇ごと/ }).click();
  await expect(table.locator("tbody tr")).toHaveCount(5);
});

// 材料の読みは1つずつ失敗させる。F の走の読みが要るように1号艇を F持ちにし、ほかの DB の読みは openLater の控えで返す
const MATERIALS = [
  ["F数", "**/rest/v1/race_entries?*f_count*"],
  ["前付けの回数", "**/rest/v1/rpc/get_racer_front_taking_counts*"],
  ["モーターの使用開始日", "**/rest/v1/venue_motor_start_dates?*"],
  ["期別成績", "**/rest/v1/racer_period_stats?*"],
  ["コースの平均", "**/rest/v1/rpc/get_course_win_rate_baseline*"],
  ["F持ち選手の走", "**/rest/v1/rpc/get_racer_scoped_race_rows*"],
];

async function openWithFailure(page, pattern, before) {
  const laterRows = rows.map((r) => ({ ...r, race_id: "2026-11-05-02-05" }));
  // 差し替えをやめる時は unroute を使わず、下の控えに落とす
  let broken = true;
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // 後に足した route が先に当たる
  const hint = await openLater(page, PERIODS, async () => {
    await page.route("**/rest/v1/race_entries?*f_count*", (route) =>
      route.fulfill({ json: laterRows }),
    );
    await page.route(pattern, (route) =>
      broken ? route.fulfill({ status: 500, json: {} }) : route.fallback(),
    );
    // 録画に無い /api は外へ出さず、無い物として返す
    await page.route("**/api/analogy/**", (route) =>
      route.fulfill({ status: 404, json: {} }),
    );
    await before?.();
  });
  return { hint, errors, restore: () => (broken = false) };
}

for (const width of [375, 1440]) {
  for (const [name, pattern] of MATERIALS) {
    test(`${width}px: ${name}が読めなくても、取れた札を欠けの断り付きで出し、開ける`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const { hint, errors, restore } = await openWithFailure(page, pattern);
      const notice = hint.getByRole("alert");
      // 本人の成績が抜けた時は、何が抜けたかを言う
      await expect(notice).toContainText(
        /期別成績|コースの平均/.test(name)
          ? "選手本人の成績を読み込めませんでした"
          : "読み込めなかったヒントがあります",
      );
      const retry = await notice.getByRole("button").boundingBox();
      expect(Math.min(retry.width, retry.height)).toBeGreaterThanOrEqual(44);
      const heads = hint.locator("button.race-hint__head");
      await expect(hint.locator(".race-hint__card").first()).toBeVisible();
      for (let i = 0; i < (await heads.count()); i++) {
        await heads.nth(i).click();
        await expect(hint.locator(".race-hint__detail")).toBeVisible();
      }
      expect(errors).toEqual([]);
      restore();
      await notice.getByRole("button").click();
      await expect(hint.locator(".race-hint__card").first()).toBeVisible();
      await expect(notice).toHaveCount(0);
    });
  }
}

test("欠けがあって札が1枚も無い時は、当てはまる物が無いと言わず、失敗にする", async ({
  page,
}) => {
  // 級が無いと札は作れない
  await openWithFailure(page, MATERIALS[1][1], () =>
    page.route("**/api/predictions/2026-11-05*", async (route) => {
      const url = route.request().url().replace("2026-11-05", "2026-09-22");
      const json = await (await fetchRecorded(route, { url })).json();
      for (const race of json.races) race.result = null;
      const text = JSON.stringify(json, (k, v) =>
        k === "grade" ? undefined : v,
      ).replaceAll("2026-09-22", "2026-11-05");
      await route.fulfill({ body: text, contentType: "application/json" });
    }),
  );
  await expect(
    page.getByText("龍神ヒントを読み込めませんでした"),
  ).toBeVisible();
  await expect(page.getByText("当てはまるヒントなし")).toHaveCount(0);
});

// 1号艇の級と2号艇の級を替える。F持ちの札が、見出しにする線に届かない大きさになる組み合わせ
const grades = (page) => () =>
  page.route("**/api/predictions/2026-11-05*", async (route) => {
    const url = route.request().url().replace("2026-11-05", "2026-09-22");
    const json = await (await fetchRecorded(route, { url })).json();
    for (const race of json.races) race.result = null;
    const text = JSON.stringify(json, (k, v) =>
      v?.grade && (v.number === 1 || v.number === 2)
        ? { ...v, grade: v.number === 1 ? "A2" : "B2" }
        : v,
    ).replaceAll("2026-09-22", "2026-11-05");
    await route.fulfill({ body: text, contentType: "application/json" });
  });

for (const index of [3, 4]) {
  test(`${MATERIALS[index][0]}が読めなくても、F持ちの札は残る`, async ({
    page,
  }) => {
    const { hint } = await openWithFailure(
      page,
      MATERIALS[index][1],
      grades(page),
    );
    await expect(hint.getByRole("alert")).toBeVisible();
    await expect(hint.locator(".race-hint__card").first()).toContainText(
      "F持ち",
    );
  });
}

for (const width of [375, 768, 1440]) {
  test(`${width}px: 2つ読めない時の再読み込みは、札を残して失敗した物だけ取り直す`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    let broken = true;
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    // 前付けの回数と期別成績の2つ
    const { hint, errors } = await openWithFailure(
      page,
      MATERIALS[1][1],
      async () => {
        await page.route(MATERIALS[3][1], async (route) => {
          if (broken) return route.fulfill({ status: 500, json: {} });
          await gate;
          return route.fallback();
        });
      },
    );
    const notice = hint.getByRole("alert");
    const cards = hint.locator(".race-hint__card");
    await expect(notice).toBeVisible();
    const before = await cards.allInnerTexts();
    const asked = [];
    page.on("request", (r) => asked.push(r.url()));
    broken = false;
    await notice.getByRole("button").click();
    await expect(notice).toHaveText("読み込み中");
    expect(await cards.allInnerTexts()).toEqual(before);
    release();
    await expect
      .poll(() => asked.some((u) => u.includes("front_taking_counts")))
      .toBe(true);
    expect(
      asked.filter((u) =>
        /venue_motor_start_dates|get_course_win_rate_baseline|race_entries\?.*f_count/.test(
          u,
        ),
      ),
    ).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("F持ち選手の走だけが欠けた時の再読み込みは、返事が来るまで読み込み中のまま", async ({
  page,
}) => {
  const pattern = MATERIALS[5][1];
  const { hint, restore } = await openWithFailure(page, pattern);
  const notice = hint.getByRole("alert");
  await expect(notice).toBeVisible();
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  await page.route(pattern, async (route) => {
    await gate;
    return route.fallback();
  });
  restore();
  await notice.getByRole("button").click();
  // すぐ「再読み込み」に戻らないことを、間を置いて見る
  await page.waitForTimeout(1000);
  await expect(notice).toHaveText("読み込み中");
  release();
  await expect(notice).toHaveCount(0);
});

test("開いた札は、取り直して並びが替わっても同じ種類のまま", async ({
  page,
}) => {
  const { hint, restore } = await openWithFailure(
    page,
    MATERIALS[3][1],
    grades(page),
  );
  const cards = hint.locator(".race-hint__card");
  await expect(cards.first()).toContainText("F持ち");
  await cards.first().locator("button.race-hint__head").click();
  restore();
  await hint.getByRole("alert").getByRole("button").click();
  await expect(hint.getByRole("alert")).toHaveCount(0);
  await expect(cards.first()).not.toContainText("F持ち");
  await expect(
    cards.filter({ has: page.locator(".race-hint__detail") }),
  ).toContainText("F持ち");
});
