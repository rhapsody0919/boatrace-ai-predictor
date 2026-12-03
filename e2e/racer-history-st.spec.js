import { test, expect } from "./fixtures.js";

/**
 * レース一覧（10走ずつのページ。新しい順）から、race_id の走の行を探す。1ページ目に無ければ「次へ →」で送る。
 * 録画に無い取得が本番へ素通しすると、録画の時刻より後の走が前に入り、狙いの走が2ページ目以降に
 * 押し出される（BOA-1051 で選手の race_entries の取得の URL が変わったとき、5250 は録画後10走・
 * 3928 は9走で起きた）。何ページ目にあるかは表示の仕様ではないので、ページに依らずに引く
 */
async function findRaceRow(page, raceId) {
  const row = page.locator("tr", {
    has: page.locator(`a[href$="/race/${raceId}"]`),
  });
  const next = page
    .locator(".racer-vc-pager")
    .getByRole("button", { name: "次へ →" });
  await expect(
    page.locator(".racer-vc-race-list tbody tr").first(),
  ).toBeVisible({ timeout: 30000 });
  for (let i = 0; i < 20; i += 1) {
    if ((await row.count()) > 0) break;
    if ((await next.count()) === 0 || (await next.isDisabled())) break;
    await next.click();
  }
  return row;
}

/**
 * 選手ページの履歴は本番ST（race_start_timings）と公式の着欄の記号を出す（BOA-576）。
 * 以前は ST を展示ST（exhibition_data.start_timing）から出し、落・転・妨などの走を「着外(順位不明)」としていた。
 * 選手5250の本番データ（2026-09-30 確認）:
 * - 9/24 桐生10R: 本番ST 0.02（展示ST 0.06）、3着
 * - 9/21 桐生11R: 本番ST 0.11（展示ST 0.09）、着欄「落」
 */
test("選手ページの履歴: 本番STと公式の記号を出す", async ({ page }) => {
  await page.goto("/racer/5250");
  // 行は日付のリンク先（race_id）で引く。日付は月日だけになり、R のセルには
  // 種別も入るので、文字では一意に取れない（BOA-623）
  // 9/24 は2走（5R・10R）ある。10R の行を取る
  const r0924 = await findRaceRow(page, "2026-09-24-01-10");
  await expect(r0924).toBeVisible({ timeout: 30000 });
  // ST は公式の表記（.02）。先頭の0は省く（BOA-623）
  await expect(r0924).toContainText(".02");
  await expect(r0924).not.toContainText(".06");
  const r0921 = await findRaceRow(page, "2026-09-21-01-11");
  await expect(r0921).toContainText("落");
  await expect(r0921).not.toContainText("着外");
});

// 完走が3艇未満のレースでは race_results の rank に返還艇（F）が入っていることがある。着欄に公式の記号がある走は、
// 着順より記号を優先する（「3着」と「F0.06」が同じ行に並ばない。BOA-576 のデータ精度検証）。
// 選手4069: 2026-09-22 児島1R は F.01（公式と同じ表記。BOA-583 で「F0.01」から変更）
test("選手ページの履歴: フライングの走は着順でなく F を出し、ST も F 付きで出す", async ({
  page,
}) => {
  await page.goto("/racer/4069");
  const row = await findRaceRow(page, "2026-09-22-16-01");
  await expect(row).toBeVisible({ timeout: 30000 });
  await expect(row).toContainText("F.01");
});

// 2026-09-19 戸田9R: 公式の完走は1・2号艇だけで3号艇はF0.04。race_results は rank 1-2-3 で、修正前は「3着」
test("選手ページの履歴: race_results の着順に入った返還艇（F）は「3」でなく「F」と出す", async ({
  page,
}) => {
  await page.goto("/racer/3928");
  const row = await findRaceRow(page, "2026-09-19-02-09");
  await expect(row).toBeVisible({ timeout: 30000 });
  await expect(row).toContainText("F.04");
  // 着欄は見出しが「着順」の列（BOA-569 で R のすぐ右に移したので、位置で決め打ちしない）
  const table = row.locator("xpath=ancestor::table[1]");
  const headers = await table.locator("thead th").allTextContents();
  const finishAt = headers.findIndex((h) => h.trim() === "着順");
  expect(finishAt).toBeGreaterThan(-1);
  const cells = await row.locator("td").allTextContents();
  expect(cells[finishAt].trim()).toBe("F");
});

// 本番STは2025-12から。展示タイムも、Kファイルからの補完（BOA-271 の前提、Phase 1 項目6）で2025-12からある。
// 展示タイムの推移は展示がある走だけで横軸を作る（見出しの期間と横軸の始まりが食い違っていた。
// PR #996 ファン評価1周目）。このテストは、補完の後に撮り直した録画で通る（補完の前の録画では
// 展示タイムが2026-03からなので、見出しと横軸が食い違って失敗する＝正しく検知する）
test("選手ページ: STの推移・展示タイムの推移の見出しと横軸の始まりが合う", async ({
  page,
}) => {
  await page.goto("/racer/5250");
  const chartOf = (title) =>
    page.locator(".racer-stat-chart").filter({
      has: page.locator("h3", { hasText: title }),
    });
  const st = chartOf("STの推移");
  await expect(st).toBeVisible({ timeout: 30000 });
  // 期間は見出しでなく「?」の頭に出す（plan.md §14、オーナー 2026-12-03）
  await expect(st.locator("h3")).not.toContainText("2025年12月以降");
  await st.locator(".term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("集計期間: 2025年12月以降");
  await page.keyboard.press("Escape");
  // 横軸の日付の目盛り（共通の推移の図、P-31・P-32。"25/12/27" 形式）のうち最初のもの。目盛りは
  // 最初・1/3・2/3・最後の走に付く
  const firstTick = (chart) =>
    chart
      .locator(".trc-day")
      .evaluateAll(
        (els) =>
          els
            .map((el) => el.textContent.trim())
            .find((t) => /^\d{2}\/\d{1,2}\/\d{1,2}$/.test(t)) ?? null,
      );
  // データの最初の日付: 図の左端の点を押して出る吹き出しの1行目（"12/27 桐生 10R"）の月と、
  // 最初の目盛りの年から取る。目盛りの字だけに依らず、描いた点から読む
  const firstPointYm = async (chart) => {
    // 画面の外にあると page.mouse の座標が図に当たらない。先に図を表示の範囲へ入れ、座標は入れた後に取る
    const grid = chart.locator(".trc-hit");
    await grid.scrollIntoViewIfNeeded();
    const label = chart.locator(".trc-tip-line").first();
    const dateRe = /^(\d{1,2})\/(\d{2}) /;
    await expect(async () => {
      const box = await grid.boundingBox();
      expect(box).not.toBeNull();
      await page.mouse.click(box.x + 1, box.y + box.height / 2);
      await expect(label).toHaveText(dateRe, { timeout: 1000 });
    }).toPass({ timeout: 15000 });
    const m = (await label.textContent()).match(dateRe);
    expect(m).not.toBeNull();
    const year = `20${(await firstTick(chart)).slice(0, 2)}`;
    return `${year}-${m[1].padStart(2, "0")}`;
  };
  // 「?」の頭の「集計期間: 2025年12月以降」から年月を読む
  const headingYm = async (chart) => {
    await chart.locator(".term-hint__button").click();
    const m = (await page.locator(".term-hint__popover").textContent()).match(
      /集計期間: (\d{4})年(\d{1,2})月以降/,
    );
    await page.keyboard.press("Escape");
    expect(m).not.toBeNull();
    return `${m[1]}-${m[2].padStart(2, "0")}`;
  };
  // 見出しの年月とデータの最初の日付の年月が同じ。最初に見える目盛りは見出しの年月より前でない
  const expectAxisMatchesHeading = async (chart) => {
    const ym = await headingYm(chart);
    expect(await firstPointYm(chart)).toBe(ym);
    const tick = await firstTick(chart);
    expect(tick).not.toBeNull();
    const [yy, mm] = tick.split("/");
    expect(`20${yy}-${mm.padStart(2, "0")}` >= ym).toBe(true);
  };
  await expectAxisMatchesHeading(st);
  const ex = chartOf("展示タイムの推移");
  await expect(ex.locator("h3")).not.toContainText("2025年12月以降");
  await ex.locator(".term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("集計期間: 2025年12月以降");
  await page.keyboard.press("Escape");
  await expectAxisMatchesHeading(ex);
});
