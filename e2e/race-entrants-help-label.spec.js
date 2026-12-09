import { test, expect } from "./fixtures.js";

// 出走6艇の見出しの「?」の前の「イン屋の札」（#4068 のファン評価 P2 の続き）。
// 「?」が見出し（出走6艇）の説明に読めたので、札の説明だと分かる小さな字を前に置く。札が付く選手がいるときだけ。
// 戸田5R（確定済み。race-entrants-inya.spec.js と同じレース）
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

test("札が付く選手がいると「?」の前に「イン屋の札」が出て、「?」の文は「対象は」で始まる。375px・320px で横にはみ出さない", async ({
  page,
}) => {
  await page.route(COUNTS, (route) => {
    const ids = route.request().postDataJSON().p_racer_ids;
    return route.fulfill({ json: [{ racer_id: ids[2], runs: 40, taken: 20 }] });
  });
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await noRookies(page);
    await page.goto(RACE);
    const entrants = page.getByTestId("race-entrants");
    await expect(entrants.locator(".race-entrants__item")).toHaveCount(6, {
      timeout: 25000,
    });
    const label = page.getByTestId("race-entrants-help-label");
    await expect(label).toHaveText("イン屋の札");
    const head = page.locator(".race-entrants__head");
    // 見出し → 札の名 → 「?」の順
    await expect(head).toContainText("出走6艇");
    const box = await head.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  }
  await page.locator(".race-entrants__head button").click();
  const hint = page.locator(".term-hint__popover");
  await expect(hint.getByText("対象は、このレースより前の")).toBeVisible();
  await expect(hint.getByText("入れるのは")).toHaveCount(0);
});

test("札が付く選手がいないと「イン屋の札」も「?」も出ない", async ({
  page,
}) => {
  await page.route(COUNTS, (route) => route.fulfill({ json: [] }));
  await noRookies(page);
  await page.goto(RACE);
  const entrants = page.getByTestId("race-entrants");
  await expect(entrants.locator(".race-entrants__item")).toHaveCount(6, {
    timeout: 25000,
  });
  await expect(page.getByTestId("race-entrants-help-label")).toHaveCount(0);
  await expect(page.locator(".race-entrants__head button")).toHaveCount(0);
});
