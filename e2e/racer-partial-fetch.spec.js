import { test, expect } from "./fixtures.js";

/**
 * 選手ページの取得の一部が落ちたときの画面（2026-12-28）。
 * ニュースか最新の出走だけの失敗では、名前と成績を出し、落ちた所は失敗の表示と取り直しにする。
 * 失敗の間は noindex にしない。プロフィールの失敗は今まで通り画面全体の失敗。
 *
 * 級の取得は race_entries の select=grade,race_id（ほかの race_entries の読みは止めない）
 */
const NEWS = "**/rest/v1/racer_news*";
const LATEST = /\/rest\/v1\/race_entries\?select=grade(%2C|,)race_id/;

// 差し替えは外さずに旗を倒す（page.unroute を使わない。e2e/fixtures.js）
async function failWhile(page, url) {
  const state = { failing: true };
  await page.route(url, (route) => (state.failing ? route.abort() : route.fallback()));
  return state;
}

// 級もニュースも無い返り（ニュースの無い、A1 でない選手）にする。失敗の guard が無ければ noindex になる条件
const empty = (page, url) =>
  page.route(url, (route) => route.fulfill({ contentType: "application/json", body: "[]" }));

async function expectBodyShown(page) {
  await expect(page.locator(".racer-profile-header h1")).toHaveText("池田浩二");
  await expect(page.locator(".racer-performance-stats h2").first()).toHaveText("池田浩二の成績・調子");
  await expect(page.locator(".racer-profile-error")).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^index/);
}

test("ニュースだけが落ちても名前と成績を出し、ニュースの所は失敗の表示と取り直しにする", async ({ page }) => {
  await empty(page, LATEST);
  const news = await failWhile(page, NEWS);
  await page.goto("/racer/3941");
  await expectBodyShown(page);
  const error = page.locator("#racer-news .inline-fetch-error");
  await expect(error).toContainText("ニュースを読み込めませんでした");
  news.failing = false;
  await error.getByRole("button").click();
  await expect(error).toHaveCount(0);
});

test("最新の出走だけが落ちても名前と成績を出し、級は失敗の表示と取り直しにする", async ({ page }) => {
  await empty(page, NEWS);
  const latest = await failWhile(page, LATEST);
  await page.goto("/racer/3941");
  await expectBodyShown(page);
  const error = page.locator(".inline-fetch-error", { hasText: "直近の出走表の級と勝率を読み込めませんでした" });
  await expect(error).toBeVisible();
  await expect(page.locator(".racer-profile-header-grade")).toHaveCount(0);
  latest.failing = false;
  await error.getByRole("button").click();
  await expect(page.locator(".racer-profile-header-grade")).toHaveText("A1");
  await expect(error).toHaveCount(0);
});

test("プロフィールが落ちたときは画面全体の失敗のまま", async ({ page }) => {
  await failWhile(page, "**/rest/v1/racer_profiles*");
  await page.goto("/racer/3941");
  await expect(page.locator(".racer-profile-error")).toContainText("登録番号3941");
  await expect(page.locator(".racer-performance-stats")).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^index/);
});

// 最新の出走が遅い間も、名前と期別成績は出す（2026-12-28。検索ロボットの遅い取得で本文が出なかった）。
// 返事を止めて、合図で返す。返す行はここに書く（録画の撮り直しに依らない）
const LATEST_ROW = [{ grade: "A1", race_id: "2026-12-05-02-01", win_rate: 7, local_win_rate: 6, global_2rate: 50, f_count: 0, motor_number: 14 }];
const answer = (rows) => (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify(rows) });

async function holdLatest(page) {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  await page.route(LATEST, async (route) => {
    const handle = await gate;
    await handle(route);
  });
  return release;
}

async function expectProfileAndPeriodShown(page) {
  await expect(page.locator(".racer-profile-header h1")).toHaveText("池田浩二");
  await expect(page.getByTestId("racer-summary")).toBeVisible();
  await expect(page.locator("#racer-official table").first()).toBeVisible();
  await expect(page.locator(".racer-profile-loading")).toHaveCount(0);
}

const headOf = (page) =>
  page.evaluate(() => ({
    title: document.title,
    canonical: document.querySelector('link[rel="canonical"]')?.href,
    jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent),
  }));

test("最新の出走が遅い間も名前と期別成績を出し、届いても見出しの高さと title・canonical・構造化データは変わらない", async ({ page }) => {
  const release = await holdLatest(page);
  await page.goto("/racer/3941");
  await expectProfileAndPeriodShown(page);
  const header = page.locator(".racer-profile-header");
  await expect(page.locator(".racer-profile-header-grade")).toHaveCount(0);
  await expect(page.locator("#racer-news")).toHaveCount(0);
  const before = { head: await headOf(page), height: (await header.boundingBox()).height };
  release(answer(LATEST_ROW));
  await expect(page.locator(".racer-profile-header-grade")).toHaveText("A1");
  expect(await headOf(page)).toEqual(before.head);
  expect(Math.abs((await header.boundingBox()).height - before.height)).toBeLessThanOrEqual(1);
});

test("最新の出走が届くまでは noindex を付けず、届いて条件を満たさなければ付ける", async ({ page }) => {
  await empty(page, NEWS);
  const release = await holdLatest(page);
  await page.goto("/racer/3941");
  await expectProfileAndPeriodShown(page);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^index/);
  release(answer([]));
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^noindex/);
});

test("最新の出走が遅れて落ちても、名前と期別成績は出たまま級だけ失敗の表示にする", async ({ page }) => {
  await empty(page, NEWS);
  const release = await holdLatest(page);
  await page.goto("/racer/3941");
  await expectProfileAndPeriodShown(page);
  release((route) => route.abort());
  await expect(page.locator(".inline-fetch-error", { hasText: "直近の出走表の級と勝率を読み込めませんでした" })).toBeVisible();
  await expectProfileAndPeriodShown(page);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^index/);
});

// 成績・調子の取得は1つ落ちても節ごと消さない（2026-12-28）。取れた物を出し、落ちた物の場所は失敗の表示と取り直し
const AGGREGATED = "**/rest/v1/racer_aggregated_stats*";
const formCard = (page) => page.locator(".racer-stat-card", { hasText: "全国勝率（約90日前との差）" });
const avgStCard = (page) => page.locator(".racer-stat-card", { hasText: "平均ST（公式）" });

test("成績の取得が1つ落ちても残りの節を出し、落ちた所は取り直せる", async ({ page }) => {
  await page.route(LATEST, answer(LATEST_ROW));
  const aggregated = await failWhile(page, AGGREGATED);
  await page.goto("/racer/3941");
  const stats = page.locator("#racer-stats");
  const error = stats.locator(".inline-fetch-error", { hasText: "平均STを読み込めませんでした" });
  await expect(error).toBeVisible();
  await expect(formCard(page)).toBeVisible();
  await expect(avgStCard(page)).toHaveCount(0);
  await expect(stats).toHaveAttribute("data-snapshot-history", "error");
  aggregated.failing = false;
  await error.getByRole("button").click();
  await expect(avgStCard(page)).toBeVisible();
  await expect(error).toHaveCount(0);
});

test("最新の出走が遅い間も成績の節を出し、調子は枠で待つ", async ({ page }) => {
  const release = await holdLatest(page);
  await page.goto("/racer/3941");
  await expect(avgStCard(page)).toBeVisible();
  await expect(formCard(page)).toHaveAttribute("aria-busy", "true");
  const before = (await formCard(page).boundingBox()).height;
  release(answer(LATEST_ROW));
  await expect(formCard(page)).not.toHaveAttribute("aria-busy", "true");
  await expect(formCard(page).locator(".racer-stat-value")).toHaveText("7.00");
  expect(Math.abs((await formCard(page).boundingBox()).height - before)).toBeLessThanOrEqual(1);
});

test("最新の出走が落ちても成績の節は出し、調子の所だけ失敗の表示にする", async ({ page }) => {
  await failWhile(page, LATEST);
  await page.goto("/racer/3941");
  await expect(page.locator("#racer-stats .inline-fetch-error", { hasText: "全国勝率を読み込めませんでした" })).toBeVisible();
  await expect(avgStCard(page)).toBeVisible();
});

// 級の失敗は要約の後に出す。遅れて出ても名前・要約・PC の左の目次は動かない
for (const width of [375, 1440]) {
  test(`最新の出走が遅れて落ちても、名前・要約・目次の位置が変わらない ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const release = await holdLatest(page);
    await page.goto("/racer/3941");
    await expectProfileAndPeriodShown(page);
    const parts = [page.locator(".racer-profile-header"), page.getByTestId("racer-summary")];
    if (width === 1440) parts.push(page.locator(".racer-pc__rail .racer-toc"));
    const boxes = () => Promise.all(parts.map(async (part) => Math.round((await part.boundingBox()).y)));
    await expect(parts.at(-1)).toBeVisible();
    const before = await boxes();
    release((route) => route.abort());
    const error = page.locator(".inline-fetch-error", { hasText: "直近の出走表の級と勝率を読み込めませんでした" });
    await expect(error).toBeVisible();
    expect(await boxes()).toEqual(before);
    const summary = await page.getByTestId("racer-summary").boundingBox();
    expect((await error.boundingBox()).y).toBeGreaterThanOrEqual(summary.y + summary.height);
  });
}

// 出走表の勝率が注に足されても行数が増えず、要約の下が動かない
test("最新の出走が届いても要約の高さが変わらない 1440px", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const release = await holdLatest(page);
  await page.goto("/racer/3941");
  await expectProfileAndPeriodShown(page);
  const summary = page.getByTestId("racer-summary");
  const note = page.getByTestId("racer-summary-note");
  await expect(note).not.toContainText("7.00");
  const before = (await summary.boundingBox()).height;
  release(answer(LATEST_ROW));
  await expect(note).toContainText("7.00");
  expect(Math.abs((await summary.boundingBox()).height - before)).toBeLessThanOrEqual(1);
});

// 成績のカードの並びの中の失敗の表示は、待ちの枠と同じ高さ（下が動かない）
for (const width of [375, 1440]) {
  test(`調子の失敗の表示は待ちの枠と同じ高さで、下の札が動かない ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const release = await holdLatest(page);
    await page.goto("/racer/3941");
    const waiting = formCard(page);
    await expect(waiting).toHaveAttribute("aria-busy", "true");
    await expect(avgStCard(page)).toBeVisible();
    // 絞り込みの履歴が届くと PC の2列に組み替わる。組み替わった後で比べる
    await expect(page.locator("#racer-stats .racer-cond-stats")).toBeVisible();
    await expect(page.locator("#racer-stats .racer-stat-chart").first()).toBeVisible();
    // 成績の節の見出しからの相対の位置で比べる（節より上の到着の影響を受けないよう、1回の評価で測る）
    const offsets = () =>
      page.evaluate(() => {
        const stats = document.querySelector("#racer-stats");
        const top = stats.querySelector("h2").getBoundingClientRect().top;
        const [slot, next] = stats.querySelector(".racer-stat-cards-grid").children;
        const rect = slot.getBoundingClientRect();
        return { y: rect.top - top, height: rect.height, next: next.getBoundingClientRect().top - top };
      });
    const before = await offsets();
    release((route) => route.abort());
    const error = page.locator("#racer-stats .inline-fetch-error", { hasText: "全国勝率" });
    await expect(error).toBeVisible();
    const after = await offsets();
    for (const key of ["y", "height", "next"]) expect(Math.abs(after[key] - before[key]), key).toBeLessThanOrEqual(1);
  });
}

// 要約に公式の級があるときだけ「そのまま見られます」を添える（新人・長期休みは期別の行が無い）
for (const [name, rows, shown] of [["ある", null, 1], ["ない", [], 0]]) {
  test(`直近の出走表の失敗の表示: 要約に公式の級が${name}選手`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    if (rows) await page.route("**/rest/v1/racer_period_stats*", answer(rows));
    await failWhile(page, LATEST);
    await page.goto("/racer/3941");
    const error = page.locator(".inline-fetch-error", { hasText: "直近の出走表の級と勝率を読み込めませんでした。" });
    await expect(page.getByTestId("racer-summary")).toBeVisible();
    await expect(error).toBeVisible();
    await expect(error.filter({ hasText: "上の公式の級と成績はそのまま見られます。" })).toHaveCount(shown);
  });
}

test("級の「再読み込み」1回で、級の札と注の出走表の勝率の両方が戻る", async ({ page }) => {
  const state = { failing: true };
  await page.route(LATEST, (route) => (state.failing ? route.abort() : answer(LATEST_ROW)(route)));
  await page.goto("/racer/3941");
  const error = page.locator(".inline-fetch-error", { hasText: "直近の出走表" });
  await expect(error).toBeVisible();
  const note = page.getByTestId("racer-summary-note");
  await expect(note).not.toContainText("7.00");
  state.failing = false;
  await error.getByRole("button").click();
  await expect(page.locator(".racer-profile-header-grade")).toHaveText("A1");
  await expect(note).toContainText("出走表の勝率（12/05 は 7.00）");
});
