import { test, expect } from "./fixtures.js";

// 出走6艇の欄の「イン屋」の札の横の事実「前付け N走中n走」と、札の基準を書いた「?」（束16、オーナーのまとめC の承認 2026-12-02）。
// 札の判定・件数は race-entrants-inya.spec.js と同じ RPC の応答（get_racer_front_taking_counts）を差し替えて見る。
// 戸田5R（一般、確定済み。race-entrants-inya.spec.js と同じレース）
const RACE = "/race/2026-09-22-02-05";
const COUNTS = "**/rest/v1/rpc/get_racer_front_taking_counts*";
// 新人の札（race-rookie-badge）の「?」も見出しに出るので、run_facts を差し替えて新人のいないレースにする
const noRookies = (page) =>
  page.route("**/rest/v1/run_facts*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "content-range": "0-0/2000",
        "access-control-allow-origin": "*",
        "access-control-expose-headers": "Content-Range",
      },
      body: JSON.stringify([{ race_date: "2010-01-01" }]),
    }),
  );

const stubCounts = (page, rows) =>
  page.route(COUNTS, (route) => {
    const ids = route.request().postDataJSON().p_racer_ids;
    return route.fulfill({ json: rows(ids) });
  });

test("札の付く選手の横に「前付け N走中n走」が出て、見出しの「?」は札の基準を1つだけ書く", async ({
  page,
}) => {
  await stubCounts(page, (ids) => [
    { racer_id: ids[2], runs: 241, taken: 98 },
    { racer_id: ids[5], runs: 157, taken: 120 },
    { racer_id: ids[1], runs: 19, taken: 19 }, // 走数が下限に足りない（札なし・事実も出さない）
  ]);
  await noRookies(page);
  await page.goto(RACE);
  const entrants = page.getByTestId("race-entrants");
  await expect(entrants.locator(".race-entrants__item")).toHaveCount(6, {
    timeout: 25000,
  });
  await expect(page.getByTestId("race-entrants-inya-3")).toBeVisible();
  await expect(page.getByTestId("race-entrants-inya-facts-3")).toHaveText(
    "前付け 241走中98走",
  );
  await expect(page.getByTestId("race-entrants-inya-facts-6")).toHaveText(
    "前付け 157走中120走",
  );
  // 札と事実の間は 8px
  const badgeBox = await page.getByTestId("race-entrants-inya-3").boundingBox();
  const factsBox = await page.getByTestId("race-entrants-inya-facts-3").boundingBox();
  expect(Math.round(factsBox.x - (badgeBox.x + badgeBox.width))).toBe(8);
  // 札の無い選手には事実を添えない
  await expect(entrants.locator(".race-entrants__inya-facts")).toHaveCount(2);

  // 欄の頭に小さな見出し「出走6艇」があり、「?」はその見出しに1つだけ。基準の数字は frontTaking.js の定数から出す
  const head = page.locator(".race-entrants__head");
  await expect(head).toContainText("出走6艇");
  await expect(entrants.locator(".term-hint__button")).toHaveCount(0);
  const hints = head.locator(".term-hint__button");
  await expect(hints).toHaveCount(1);
  await hints.click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover).toContainText("このレースより前の、2年以内");
  await expect(popover).toContainText("1号艇の走は入れません");
  await expect(popover).toContainText("20走以上");
  await expect(popover).toContainText("30%以上");
  await expect(popover).not.toContainText("数え");
});

test("札の付く選手がいなければ事実も「?」も出さない", async ({ page }) => {
  await stubCounts(page, (ids) => [{ racer_id: ids[1], runs: 19, taken: 19 }]);
  await noRookies(page);
  await page.goto(RACE);
  const entrants = page.getByTestId("race-entrants");
  await expect(entrants.locator(".race-entrants__item")).toHaveCount(6, {
    timeout: 25000,
  });
  await expect(entrants.locator(".race-entrants__inya")).toHaveCount(0);
  await expect(entrants.locator(".race-entrants__inya-facts")).toHaveCount(0);
  await expect(page.locator(".race-entrants__head")).toContainText("出走6艇");
  await expect(page.locator(".race-entrants__head .term-hint__button")).toHaveCount(0);
});

for (const width of [375, 320]) {
  test(`スマホ幅（${width}px）でも事実は1行で、欄が横に溢れない（札が6号艇・5文字の名の行）`, async ({
  page,
}) => {
  await stubCounts(page, (ids) => [
    { racer_id: ids[5], runs: 241, taken: 98 },
    { racer_id: ids[3], runs: 157, taken: 120 },
  ]);
  {
    await page.setViewportSize({ width, height: 900 });
    await noRookies(page);
    await page.goto(RACE);
    const entrants = page.getByTestId("race-entrants");
    await expect(entrants.locator(".race-entrants__inya-facts")).toHaveCount(
      2,
      { timeout: 25000 },
    );
    const m = await page.evaluate(() => {
      const list = document.querySelector('[data-testid="race-entrants"]');
      const facts = [...list.querySelectorAll(".race-entrants__inya-facts")];
      return {
        // 1行か（折れると高さが行の高さの1.5倍を超える）
        oneLine: facts.every((e) => {
          const lineHeight = parseFloat(getComputedStyle(e).lineHeight) || 20;
          return e.getBoundingClientRect().height <= lineHeight * 1.5;
        }),
        // 欄の右からはみ出した事実の量の最大
        spill: Math.max(
          ...facts.map(
            (e) =>
              e.getBoundingClientRect().right -
              list.getBoundingClientRect().right,
          ),
        ),
        pageOverflow:
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      };
    });
    expect(m.oneLine, `${width}px: 事実が1行`).toBe(true);
    expect(m.spill, `${width}px: 欄の右へのはみ出し`).toBeLessThanOrEqual(1);
    expect(m.pageOverflow, `${width}px: ページの横スクロール`).toBeLessThanOrEqual(1);
  }
});
}
