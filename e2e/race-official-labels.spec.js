import { test, expect } from "./fixtures.js";

/**
 * レース詳細の頭に公式の札「進入固定」「安定板使用」（race_conditions.race_labels）を出す。
 * 札なし・未取得・取得の失敗・遅れでは何も出さず、見出しと出走表の位置は札の有無で変わらない。
 * 予測は録画、札の読みだけを差し替える
 */
const RACE = "2026-09-27-20-12";
const OTHER = "2026-09-27-20-11";
const LABELS_URL = /\/rest\/v1\/race_conditions\?.*race_labels/;
const BOTH = [{ race_id: RACE, race_labels: ["進入固定", "安定板使用"] }];

const chips = (page) => page.locator(".race-detail-kicker [data-testid^='race-label-']");

async function open(page, answer, { width = 375, lang = "" } = {}) {
  await page.setViewportSize({ width, height: 812 });
  await page.route(LABELS_URL, answer);
  const asked = page.waitForRequest(LABELS_URL);
  await page.goto(`${lang}/race/${RACE}`);
  await expect(page.locator(".page-header h1 .race-detail-stage")).toBeVisible({ timeout: 25000 });
  await expect(page.getByTestId("race-number-strip")).toBeVisible();
  await asked;
}
const rows = (json) => (route) => route.fulfill({ status: 200, json });

const topsOf = (page) =>
  page.evaluate(() =>
    [".page-header h1", "[data-testid='race-number-strip']"].map((s) =>
      Math.round(document.querySelector(s).getBoundingClientRect().top + window.scrollY),
    ),
  );

test("札があれば節タイトルの行に出て、「?」で説明が開く", async ({ page }) => {
  await open(page, rows(BOTH));
  await expect(chips(page)).toHaveCount(2);
  const fixed = page.getByTestId("race-label-fixedEntry");
  await expect(fixed).toContainText("進入固定");
  await expect(page.getByTestId("race-label-stabilizer")).toContainText("安定板使用");
  await fixed.getByRole("button").click();
  await expect(page.locator(".term-hint__popover")).toContainText(/枠番のとおりのコース.*前付けは無い.*締切の約60分前/);
  await page.keyboard.press("Escape");
  await page.getByTestId("race-label-stabilizer").getByRole("button").click();
  await expect(page.locator(".term-hint__popover")).toContainText(/艇を安定させる板.*締切の約60分前/);
});

for (const [label, answer] of [
  ["札なしを確かめた", rows([{ race_id: RACE, race_labels: [] }])],
  ["未取得（ほかのレースだけ札がある）", rows([{ race_id: OTHER, race_labels: ["進入固定"] }])],
  ["取得の失敗", (route) => route.fulfill({ status: 500, json: { message: "x" } })],
  ["本文が null の 503", (route) => route.fulfill({ status: 503, contentType: "application/json", body: "null" })],
  ["届かない（待たずに出す）", () => {}],
]) {
  test(`${label}: 札も「札なし」の文も出さず、見出しと出走表は出る`, async ({ page }) => {
    await open(page, answer);
    await page.waitForTimeout(500); // 応答が画面に届いた後も出ないこと
    await expect(chips(page)).toHaveCount(0);
    await expect(page.locator(".race-detail-kicker")).toHaveText(/^G1\?第13回ヤングダービー/);
  });
}

for (const width of [375, 393, 1440]) {
  test(`${width}px: 札が2枚でも見出しと表が下がらず、横にはみ出さない`, async ({ page }) => {
    await open(page, rows([]), { width });
    const without = await topsOf(page);
    await page.evaluate(() => localStorage.clear());
    await open(page, rows(BOTH), { width });
    await expect(chips(page)).toHaveCount(2);
    expect(await topsOf(page)).toEqual(without);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

for (const [lang, fixed, plate] of [
  ["/en", "Fixed courses", "Stabilizers on"],
  ["/ko", "진입 고정", "안정판 사용"],
  ["/zh-TW", "進場固定", "使用穩定板"],
]) {
  test(`${lang} は訳した札が出て、横にはみ出さない`, async ({ page }) => {
    await open(page, rows(BOTH), { lang });
    await expect(chips(page)).toContainText([fixed, plate]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("直前情報のタブを開くと札を読み直し、後から付いた札が出る", async ({ page }) => {
  let answer = [{ race_id: RACE, race_labels: ["進入固定"] }];
  await open(page, (route) => route.fulfill({ status: 200, json: answer }));
  await expect(chips(page)).toHaveCount(1);
  answer = BOTH; // 安定板使用が後から付いた
  await page.clock.setFixedTime(await page.evaluate(() => Date.now() + 3 * 60 * 1000)); // 控えの2分を過ぎる
  await page.getByRole("tab", { name: "直前情報" }).click();
  await expect(chips(page)).toHaveCount(2);
});
