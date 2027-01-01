// 展示の前に開いたままで展示の値が入ったら、前の走の順位まで読み終えるまで「発表前」と1着の見込みを残し、1回で差し替える。順位・展示進入・オリジナル展示の失敗と遅れでは展示タイムを止めず、足りない項目だけを書く。展示後の行が先に届いても「発表前」と言わない
import { test, expect } from "./fixtures.js";
import { RACE_ID, serve } from "./outer-alert-live-mock.js";

test.describe.configure({ timeout: 120_000 });

const BOATS = [1, 2, 3, 4, 5, 6];
const PRE = BOATS.map((b) => ({ race_id: RACE_ID, boat_number: b, exhibition_time: null, start_timing: null, today_weight: 52, is_absent: false, exhibition_course: null }));

/** 展示の前の形で開き、release() の後の読み直しで展示の値を返す。ranks は前の走の順位の読み方 */
async function openBeforeExhibition(page, ranks) {
  await serve(page);
  let released = false;
  const gate = (pattern, body) => page.route(pattern, (route) => (released ? route.fallback() : route.fulfill({ json: body })));
  await gate(`**/rest/v1/exhibition_data*race_id=eq.${RACE_ID}*`, PRE);
  await gate("**/rest/v1/outer_alert_live*", []);
  await gate("**/rest/v1/race_original_exhibition*", []);
  // 前の走の展示の行（今節の前の走の順位の読み）
  await page.route("**/rest/v1/exhibition_data*2027-01-09-09-02*", ranks);
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
  await expect(page.getByTestId("oalv")).toContainText("発表前", { timeout: 40000 });
  // カードの高さが変わった回数と、1着の見込みが消えた回数を数える
  await page.getByTestId("oalv").evaluate((card) => {
    window.seen = { heights: [card.offsetHeight], lost: 0 };
    const check = () => {
      if (card.offsetHeight !== window.seen.heights.at(-1)) window.seen.heights.push(card.offsetHeight);
      if (!card.querySelector('[data-testid="oalv-forecast"]')) window.seen.lost += 1;
    };
    new MutationObserver(check).observe(card, { childList: true, subtree: true, characterData: true });
    new ResizeObserver(check).observe(card);
  });
  return async () => {
    released = true;
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  };
}

for (const width of [375, 1440]) {
  test(`${width}px: 順位の読みが遅い間は展示の前の形のままで、高さが変わるのは1回`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let answer;
    const held = new Promise((resolve) => (answer = resolve));
    const release = await openBeforeExhibition(page, async (route) => {
      await held;
      await route.fallback();
    });
    const asked = page.waitForRequest((r) => r.url().includes("2027-01-09-09-02") && r.url().includes("exhibition_data"));
    await release();
    await asked;
    await page.waitForTimeout(800);
    await expect(page.getByTestId("oalv")).toContainText("発表前");
    await expect(page.getByTestId("oalv-forecast")).toBeVisible();
    answer();
    await expect(page.getByTestId("oalv-boat-1")).toContainText("6.87", { timeout: 30000 });
    await page.waitForTimeout(800);
    const seen = await page.evaluate(() => window.seen);
    expect(seen.lost).toBe(0);
    expect(seen.heights).toHaveLength(2);
  });
}

const failed = (route) => route.fulfill({ status: 500, json: { message: "boom" } });

test("順位の読みが失敗しても展示タイムは出て、表の下に失敗を1行書く", async ({ page }) => {
  const release = await openBeforeExhibition(page, failed);
  await release();
  const row = page.getByTestId("oalv-boat-1");
  await expect(row).toContainText("6.87", { timeout: 30000 });
  await expect(row.locator(".oalv-cells > span").first()).toHaveText("");
  await expect(page.getByTestId("oalv").locator(".oalv-cells--head")).not.toContainText("前走");
  await expect(page.getByTestId("oalv").getByRole("alert")).toContainText("前走と前々走の順位を読み込めませんでした");
});

for (const [name, last, text] of [
  ["返る", (route) => route.fallback(), null],
  ["失敗になる", failed, "前走と前々走の順位を読み込めませんでした"],
]) {
  test(`順位の読みが遅い間は読み込み中で、失敗と書かない。後から${name}`, async ({ page }) => {
    let answer;
    const held = new Promise((resolve) => (answer = resolve));
    const release = await openBeforeExhibition(page, async (route) => {
      await held;
      await last(route);
    });
    await release();
    const card = page.getByTestId("oalv");
    await expect(page.getByTestId("oalv-boat-1")).toContainText("6.87", { timeout: 30000 });
    await expect(card).toContainText("前走と前々走の順位を読み込み中");
    await expect(card.getByRole("alert")).toHaveCount(0);
    answer();
    await expect(card).not.toContainText("前走と前々走の順位を読み込み中", { timeout: 30000 });
    if (text) await expect(card.getByRole("alert")).toContainText(text);
    else await expect(card.getByRole("alert")).toHaveCount(0);
  });
}

for (const [label, pattern] of [
  ["展示進入", `**/rest/v1/exhibition_data*exhibition_course*race_id=eq.${RACE_ID}*`],
  ["オリジナル展示", "**/rest/v1/race_original_exhibition*"],
]) {
  for (const [name, answer, note] of [
    ["失敗", failed, "を読み込めませんでした"],
    ["返らない", () => {}, "を読み込み中"],
  ]) {
    test(`${label}の読みが${name}でも展示タイムは出て、${label}だけを書く`, async ({ page }) => {
      const release = await openBeforeExhibition(page, (route) => route.fallback());
      await page.route(pattern, answer);
      await release();
      await expect(page.getByTestId("oalv-boat-1")).toContainText("6.87", { timeout: 30000 });
      await expect(page.getByTestId("oalv")).toContainText(`${label}${note}`);
      await expect(page.getByTestId("oalv")).not.toContainText("発表前");
      await expect(page.getByTestId("oalv").getByRole("alert")).toHaveCount(name === "失敗" ? 1 : 0);
    });
  }
}

test("展示後の行が展示の値より先に届いた時は、展示は読み込み中で、値が届けば表になる", async ({ page }) => {
  await serve(page);
  let released = false;
  await page.route(`**/rest/v1/exhibition_data*race_id=eq.${RACE_ID}*`, (route) => (released ? route.fallback() : route.fulfill({ json: PRE })));
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
  const card = page.getByTestId("oalv");
  const forecast = page.getByTestId("oalv-forecast");
  await expect(card).toContainText("読み込み中", { timeout: 40000 });
  await expect(card).not.toContainText("発表前");
  await expect(forecast).toContainText("展示後");
  released = true;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByTestId("oalv-boat-1")).toContainText("6.87", { timeout: 30000 });
  await expect(card).not.toContainText("読み込み中");
  await expect(forecast).toContainText("展示後");
});

test("前走の順位の列が後から増えても、艇の行の高さは変わらない", async ({ page }) => {
  let answer;
  const held = new Promise((resolve) => (answer = resolve));
  const release = await openBeforeExhibition(page, async (route) => {
    await held;
    await route.fallback();
  });
  await release();
  const row = page.getByTestId("oalv-boat-1");
  const head = page.getByTestId("oalv").locator(".oalv-cells--head");
  await expect(row).toContainText("6.87", { timeout: 30000 });
  await expect(head).not.toContainText("前走");
  const height = async () => (await row.boundingBox()).height;
  const before = await height();
  answer();
  await expect(head).toContainText("前々走", { timeout: 30000 });
  expect(await height()).toBe(before);
});

test("再読み込みを押すと、失敗の文はすぐ消えて読み込み中になり、表は残る", async ({ page }) => {
  let retried = false;
  const release = await openBeforeExhibition(page, (route) => (retried ? undefined : failed(route)));
  await page.route("**/rest/v1/exhibition_data*exhibition_course*race_id=eq." + RACE_ID + "*", (route) => (retried ? undefined : failed(route)));
  await release();
  const card = page.getByTestId("oalv");
  await expect(card.getByRole("alert")).toContainText("展示進入・前走と前々走の順位を読み込めませんでした", { timeout: 30000 });
  retried = true;
  await card.getByRole("button", { name: "再読み込み" }).click();
  await expect(card).toContainText("展示進入・前走と前々走の順位を読み込み中", { timeout: 2000 });
  await expect(card.getByRole("alert")).toHaveCount(0);
  await expect(page.getByTestId("oalv-boat-1")).toContainText("6.87");
});

test("着順の見込みの「展示後」は、カードの見込みと同じ時に替わる", async ({ page }) => {
  let answer;
  const held = new Promise((resolve) => (answer = resolve));
  await serve(page);
  let released = false;
  const gate = (pattern, body) => page.route(pattern, (route) => (released ? route.fallback() : route.fulfill({ json: body })));
  await gate(`**/rest/v1/exhibition_data*race_id=eq.${RACE_ID}*`, PRE);
  await gate("**/rest/v1/outer_alert_live*", []);
  await page.route("**/rest/v1/exhibition_data*2027-01-09-09-02*", async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
  const card = page.getByTestId("oalv");
  const finish = page.getByTestId("oapc-finish");
  await expect(card).toContainText("発表前", { timeout: 40000 });
  const asked = page.waitForRequest((r) => r.url().includes("2027-01-09-09-02") && r.url().includes("exhibition_data"));
  released = true;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await asked;
  await page.waitForTimeout(800);
  await expect(page.getByTestId("oalv-forecast")).toContainText("朝の予想");
  await expect(finish.locator("h3")).not.toContainText("展示後");
  answer();
  await expect(page.getByTestId("oalv-boat-1")).toContainText("6.87", { timeout: 30000 });
  await expect(finish.locator("h3")).toContainText("展示後");
});

// 直前情報を失敗させて開き、通信を戻して、前走の読みだけ遅らせて上の枠の「再読み込み」を押す
async function openFailedThenRetry(page, delay) {
  await serve(page);
  let restored = false;
  await page.route("**/rest/v1/exhibition_data*", (route) => (restored ? route.fallback() : failed(route)));
  await page.route("**/rest/v1/exhibition_data*2027-01-09-09-02*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, delay));
    await route.fallback();
  });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
  const card = page.getByTestId("oalv");
  await expect(card.getByRole("alert")).toContainText("欠場の情報を読み込めませんでした", { timeout: 40000 });
  await page.waitForTimeout(500);
  // 途中で一度でも出た字と、カードの高さの変わりを残す
  await card.evaluate((el) => {
    window.seen = { heights: [el.offsetHeight], dash: 0, stale: 0 };
    const check = () => {
      if (el.offsetHeight !== window.seen.heights.at(-1)) window.seen.heights.push(el.offsetHeight);
      // 2つ目の欄は前走（試験の値では6艇とも走っている。前々走は走が無いので「－」）
      if ([...el.querySelectorAll(".oalv-row .oalv-cells > span:nth-child(2)")].some((c) => c.textContent === "－")) window.seen.dash += 1;
      if (el.textContent.includes("展示進入を読み込めませんでした")) window.seen.stale += 1;
    };
    new MutationObserver(check).observe(el, { childList: true, subtree: true, characterData: true });
    new ResizeObserver(check).observe(el);
  });
  restored = true;
  await card.getByRole("button", { name: "再読み込み" }).click();
  return card;
}

test("失敗から再読み込みで戻る時は、表が1回で出て、「－」と前の失敗の文は出ない", async ({ page }) => {
  const card = await openFailedThenRetry(page, 700);
  await expect(page.getByTestId("oalv-boat-1")).toContainText("6.87", { timeout: 30000 });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => window.seen);
  expect(seen.dash).toBe(0);
  expect(seen.stale).toBe(0);
  expect(seen.heights).toHaveLength(2);
  await expect(card.getByRole("alert")).toHaveCount(0);
});

test("戻る時に前走の順位が5秒より遅ければ、列を出さずに読み込み中と書く", async ({ page }) => {
  const card = await openFailedThenRetry(page, 7500);
  await expect(card).toContainText("前走と前々走の順位を読み込み中", { timeout: 30000 });
  await expect(page.getByTestId("oalv-boat-1")).toContainText("6.87");
  await expect(card).not.toContainText("前走と前々走の順位を読み込み中", { timeout: 30000 });
  await expect(card.locator(".oalv-cells--head")).toContainText("前々走");
  const seen = await page.evaluate(() => window.seen);
  expect(seen.dash).toBe(0);
  expect(seen.stale).toBe(0);
});

test("再読み込みを押すと、枠はそのままでボタンが読み込み中になり、また失敗すれば元に戻る", async ({ page }) => {
  await serve(page);
  let answer;
  let held = null;
  await page.route("**/rest/v1/exhibition_data*", async (route) => {
    await held;
    await failed(route);
  });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
  const box = page.getByTestId("oalv").getByRole("alert");
  await expect(box).toContainText("欠場の情報を読み込めませんでした", { timeout: 40000 });
  const before = await box.boundingBox();
  held = new Promise((resolve) => (answer = resolve));
  await box.getByRole("button", { name: "再読み込み" }).click();
  const busy = box.getByRole("button", { name: "読み込み中" });
  await expect(busy).toBeDisabled({ timeout: 2000 });
  await expect(busy).toHaveAttribute("aria-busy", "true");
  expect(await box.boundingBox()).toEqual(before);
  answer();
  await expect(box.getByRole("button", { name: "再読み込み" })).toBeEnabled({ timeout: 30000 });
});
