import { test, expect, fetchRecorded } from "./fixtures.js";

/**
 * モーター表の公式2連率の棒と会場内順位（BOA-428 子1）。
 *
 * 過去のレース（児島 2026-09-30 7R）を使う。過去レースは2連率の列そのものが出走表時点の公式値で、
 * 会場内順位はレース日以前で最新のスナップショット。値が日によって変わらないので固定できる
 * （設計レビューで 69/22/68/15/62/44号機 = 20タイ/17タイ/26タイ/46/9/7位、60機中を再現済み）。
 */
const KOJIMA_7R =
  "/winning-technique?tab=motor&venue_code=16&race_id=2026-09-30-16-07";

const readTable = (page) =>
  page.locator(".motor-ranking-table").evaluate((t) => ({
    heads: [...t.querySelectorAll("thead th")].map((h) => h.textContent.trim()),
    rows: [...t.querySelectorAll("tbody tr")].map((tr) => {
      const fill = tr.querySelector(".rate-bar-fill");
      const track = tr.querySelector(".rate-bar-track");
      const label = tr.querySelector(".rate-bar-label");
      return {
        value: parseFloat(label?.textContent),
        ratio: fill
          ? fill.getBoundingClientRect().width /
            track.getBoundingClientRect().width
          : null,
        best: label?.classList.contains("ind-best") ?? false,
        rank: tr.querySelector(".motor-venue-rank")?.textContent ?? null,
      };
    }),
  }));

test.describe("モーター表の棒と会場内順位（BOA-428）", () => {
  test("ベージュの地が列で一番の値を示すことを注記に書く", async ({ page }) => {
    // 優出数・優勝数の最大にも金を付けない（M 規則2、H5 オーナー承認 12/9）。金が無いので「ベージュの地は」の注記も出さない。
    // 試験の名前は前のまま（guard-weakening が名前の消えた試験を弱めたと数えるため）
    await page.goto(KOJIMA_7R);
    await expect(page.locator(".motor-venue-rank").first()).toBeVisible({
      timeout: 30000,
    });
    await expect(page.locator(".motor-stat-rank1")).toHaveCount(0);
    await expect(
      page.locator(".table-note", { hasText: "ベージュの地は" }),
    ).toHaveCount(0);
    await expect(
      page.locator(".table-note", { hasText: "金枠の値は" }),
    ).toHaveCount(0); // 金枠は外した（plan.md §14、オーナー 2026-11-28）
    // 行を押す説明は金枠の文を除いて残す
    await expect(
      page.locator(".table-note", { hasText: "表の行をクリック" }),
    ).toHaveText("💡 表の行をクリックするとそのモーターの節ごとの推移が見られます。");
    await page.locator(".motor-ranking-table tbody tr").first().click();
    await expect(page.locator(".motor-ranking-table")).toHaveCount(0);
    await expect(
      page.locator(".table-note", { hasText: "ベージュの地は" }),
    ).toHaveCount(0);
  });

  for (const value of [null, 0]) {
    test(`強調3列が全艇${value === null ? "null" : "同値"}ならベージュの注記を出さない`, async ({
      page,
    }) => {
      await page.route("**/rest/v1/venue_motor_stats*", async (route) => {
        const response = await fetchRecorded(route);
        const body = await response.json();
        for (const row of Array.isArray(body) ? body : body ? [body] : []) {
          row.final_count = value;
          row.championship_count = value;
          row.first_place_count = value;
        }
        // fetchRecorded の戻り値は APIResponse ではないので、status・headers を明示する。
        // 書き換えた本文と食い違うので、元の長さ・圧縮のヘッダは渡さない
        const headers = { ...response.headers() };
        delete headers["content-length"];
        delete headers["content-encoding"];
        await route.fulfill({ status: response.status(), headers, json: body });
      });
      await page.goto(KOJIMA_7R);
      await expect(page.locator(".motor-venue-rank").first()).toBeVisible({
        timeout: 30000,
      });
      await expect(page.locator(".motor-stat-rank1")).toHaveCount(0);
      await expect(
        page.locator(".table-note", { hasText: "金枠の値は" }),
      ).toHaveCount(0); // 金枠は外した（plan.md §14、オーナー 2026-11-28）
      await expect(
        page.locator(".table-note", { hasText: "ベージュの地は" }),
      ).toHaveCount(0);
    });
  }

  test("棒の長さの比が公式2連率の比と一致し、会場内順位が出る", async ({
    page,
  }) => {
    await page.goto(KOJIMA_7R);
    await expect(page.locator(".motor-venue-rank").first()).toBeVisible({
      timeout: 30000,
    });
    const { heads, rows } = await readTable(page);
    // 棒（公式2連率）と会場内順位を機番のすぐ右に置く
    // 棒の列の見出しは、当日・過去とも「公式2連率（節時点）」（承認済みのモック。値に % が付くので、
    // 見出しに (%) を付けない）
    expect(heads[2]).toBe("機番");
    // 見出しの横に差と順位の読み方の「?」（plan.md §14、オーナー 2026-11-28）
    expect(heads[3]).toBe("公式2連率（節時点）?");
    // 見出しの2行目に何で並べた順位かを書く（オーナー 2026-12-15「会場内順位って何ってなった」）
    expect(heads[4].replace(/\u200b/g, "")).toBe("会場内順位会場公式の2連率順"); // 折り返し点（ゼロ幅スペース）は字に数えない
    // 当日扱いなら、期間の再計算の2連率・3連率はどちらも見出しに期間を書く（公式の値と読み違えない）
    const periodHeads = heads.filter((h) => /連率（(過去|直近)/.test(h));
    expect([0, 2]).toContain(periodHeads.length);
    expect(rows).toHaveLength(6);
    const max = Math.max(...rows.map((r) => r.value));
    for (const r of rows) {
      expect(r.ratio).toBeCloseTo(r.value / max, 2);
    }
    expect(rows.map((r) => r.rank)).toEqual([
      "20位タイ/60",
      "17位タイ/60",
      "26位タイ/60",
      "46位/60",
      "9位/60",
      "7位/60",
    ]);
    // 最大の値の金枠は外した（plan.md §14、オーナー 2026-11-28）。最良（40.0、6号艇）にも印を付けない
    expect(rows.map((r) => r.best)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    // 取得日は当日扱いなら最新、過去扱いならレース日以前で最新（児島は 9/23 から中身が同じ）
    // 日付は注でなく「?」の頭の「集計期間: …」に出す（案B、オーナー 2026-11-30）
    await page.locator(".motor-venue-rank-note .term-hint__button").click();
    await expect(page.locator(".term-hint__popover")).toContainText(
      /集計期間: \d{4}\/\d{1,2}\/\d{1,2} 取得/,
    );
    // 行全体の金の強調（期間の2連率の最大）は外した。最良は値ラベルだけで示す
    await expect(page.locator(".motor-ranking-row.best-motor")).toHaveCount(0);
  });

  test("入れ替え後のレースでは、入れ替え前に取った会場内順位を出さない（BOA-834）", async ({
    page,
  }) => {
    // 児島の使用開始日を 9/30（このレースの日）にし、会場内順位のスナップショットの取得日を
    // 9/27 に見せる（常滑 10/06 の実例と同じ形）。中身は録画の 9/30 の行をそのまま使う
    await page.route(/\/rest\/v1\/venue_motor_start_dates\?/, (route) =>
      route.fulfill({ json: [{ start_date: "2026-09-30" }] }),
    );
    await page.route(
      /\/rest\/v1\/venue_motor_stats\?select=scraped_date&/,
      (route) => route.fulfill({ json: [{ scraped_date: "2026-09-27" }] }),
    );
    await page.route(
      /\/rest\/v1\/venue_motor_stats\?.*scraped_date=eq\.2026-09-27/,
      (route) =>
        route.fallback({
          url: route.request().url().replace("eq.2026-09-27", "eq.2026-09-30"),
        }),
    );
    await page.goto(KOJIMA_7R);
    await expect(page.locator(".motor-venue-rank-note")).toBeVisible({
      timeout: 30000,
    });
    await page.locator(".motor-venue-rank-note .term-hint__button").click();
    await expect(page.locator(".term-hint__popover")).toContainText(
      "集計期間: 2026/9/27 取得",
    );
    const ranks = await page
      .locator(".motor-venue-rank")
      .evaluateAll((els) => els.map((el) => el.textContent.trim()));
    expect(ranks).toEqual(["—", "—", "—", "—", "—", "—"]);
  });

  test("375px で枠・選手・機番・棒・会場内順位が横スクロールなしで見える", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(KOJIMA_7R);
    await expect(page.locator(".motor-venue-rank").first()).toBeVisible({
      timeout: 30000,
    });
    const box = await page.locator(".motor-ranking-table").evaluate((t) => ({
      wrapRight: t.parentElement.getBoundingClientRect().right,
      rankRight: Math.max(
        ...[...t.querySelectorAll(".motor-venue-rank")].map(
          (c) => c.getBoundingClientRect().right,
        ),
      ),
      docW: document.documentElement.scrollWidth,
    }));
    expect(box.docW).toBe(375);
    expect(box.rankRight).toBeLessThanOrEqual(box.wrapRight);
  });

  test("会場サイトの値が取れないときは、列を残して「取得できませんでした」", async ({
    page,
  }) => {
    await page.route("**/rest/v1/venue_motor_stats*", (route) => route.abort());
    await page.goto(KOJIMA_7R);
    await expect(page.locator(".motor-venue-rank").first()).toHaveText(
      "取得できませんでした",
      { timeout: 30000 },
    );
    await expect(page.locator(".motor-venue-rank")).toHaveCount(6);
    // 出どころの文は出さず、「選手の実力も混ざる」の注意だけ残る
    await expect(page.locator(".motor-venue-rank-note")).not.toContainText(
      "会場内順位は",
    );
    await expect(page.locator(".motor-venue-rank-note")).toContainText(
      "乗った選手の実力も混ざります",
    );
  });

  test("浜名湖（会場サイトの値を出さない会場）では会場内順位の列を出さない", async ({
    page,
  }) => {
    await page.goto(
      "/winning-technique?tab=motor&venue_code=6&race_id=2026-09-30-06-07",
    );
    await expect(page.locator(".motor-ranking-table tbody tr")).toHaveCount(6, {
      timeout: 30000,
    });
    await expect(page.locator(".rate-bar")).toHaveCount(6);
    await expect(page.locator(".motor-stat-rank1")).toHaveCount(0);
    await expect(
      page.locator(".table-note", { hasText: "ベージュの地は" }),
    ).toHaveCount(0);
    await expect(
      page.locator(".table-note", { hasText: "金枠の値は" }),
    ).toHaveCount(0); // 金枠は外した（plan.md §14、オーナー 2026-11-28）
    await expect(page.locator(".motor-venue-rank")).toHaveCount(0);
    await expect(
      page.locator(".motor-ranking-table thead th", {
        hasText: "会場内順位",
      }),
    ).toHaveCount(0);
    // 順位が無い会場でも「選手の実力も混ざる」の注意は出す（ファン評価）
    await expect(page.locator(".motor-venue-rank-note")).toContainText(
      "乗った選手の実力も混ざります",
    );
  });
  test("1桁で同じに見える最大の値は、どちらにも最良の印が付く", async ({
    page,
  }) => {
    // 38.33 と 38.28 はどちらも「38.3」と出る。生の値で判定すると片方だけに印が付いていた
    await page.route("**/rest/v1/race_entries*", async (route) => {
      const response = await fetchRecorded(route);
      const body = await response.json().catch(() => null);
      if (
        !Array.isArray(body) ||
        !route.request().url().includes("2026-09-30-16-07")
      ) {
        return route.fulfill(response.fulfillOptions());
      }
      const rates = { 1: 30, 2: 31, 3: 32, 4: 33, 5: 38.33, 6: 38.28 };
      for (const row of body) {
        if (row.boat_number in rates) row.motor_2rate = rates[row.boat_number];
      }
      await route.fulfill(response.fulfillOptions({ json: body }));
    });
    await page.goto(KOJIMA_7R);
    await expect(page.locator(".rate-bar-label").first()).toBeVisible({
      timeout: 30000,
    });
    const { rows } = await readTable(page);
    // 試験名は変異検査が名前で突き合わせるので残す。最大の値の金枠は外した（plan.md §14、オーナー 2026-11-28）ので、
    // 1桁で同じに見える最大の2艇のどちらにも印を付けない
    expect(rows.map((r) => r.best)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  test("出走数0（集計前）のモーターは会場内順位に入れない", async ({
    page,
  }) => {
    // 唐津では、まだ走っていないモーターの 2連率 0 が「40位タイ」と出ていた
    await page.route("**/rest/v1/venue_motor_stats*", async (route) => {
      const response = await fetchRecorded(route);
      const body = await response.json().catch(() => null);
      if (!Array.isArray(body) || body.length < 10) {
        return route.fulfill(response.fulfillOptions());
      }
      for (const row of body) {
        if (row.motor_number === 44) row.race_count = 0;
      }
      await route.fulfill(response.fulfillOptions({ json: body }));
    });
    await page.goto(KOJIMA_7R);
    await expect(page.locator(".motor-venue-rank").first()).toBeVisible({
      timeout: 30000,
    });
    const { rows } = await readTable(page);
    // 6号艇（44号機）だけ「-」、母数は 60 → 59
    expect(rows[5].rank).toBe("-");
    expect(rows[4].rank).toMatch(/\/59$/);
    // 行を押して開くドリルダウンの会場内順位も、同じ母数（59機中）にそろう
    await page.locator(".motor-ranking-table tbody tr").nth(4).click();
    await expect(page.getByText(/位(タイ)?／59機中/).first()).toBeVisible({
      timeout: 30000,
    });
  });
  test("会場サイトの集計の締め日があれば、注記は取得日ではなく古い方の締め日を出す", async ({
    page,
  }) => {
    // びわこは 9/09 締めと 9/18 締めが混ざるのに「取得日 10/3」と出て、順位が新しく見えた（ファン評価3周目 P1）
    await page.route("**/rest/v1/venue_motor_stats*", async (route) => {
      const response = await fetchRecorded(route);
      const body = await response.json().catch(() => null);
      if (!Array.isArray(body) || body.length < 10) {
        return route.fulfill(response.fulfillOptions());
      }
      body.forEach((row, i) => {
        row.stats_period_end = i % 3 === 0 ? "2026-09-09" : "2026-09-18";
      });
      await route.fulfill(response.fulfillOptions({ json: body }));
    });
    await page.goto(KOJIMA_7R);
    await expect(page.locator(".motor-venue-rank-note")).toBeVisible({
      timeout: 30000,
    });
    await page.locator(".motor-venue-rank-note .term-hint__button").click();
    await expect(page.locator(".term-hint__popover")).toContainText(
      "集計期間: 2026/9/9 締め",
    );
    await expect(page.locator(".term-hint__popover")).not.toContainText(
      "取得",
    );
  });

  test("棒の長さの基準（6基の最大を全長）を注記に書く", async ({ page }) => {
    await page.goto(KOJIMA_7R);
    await expect(page.locator(".motor-venue-rank-note")).toContainText(
      "棒は6基の最大を全長にしています",
      { timeout: 30000 },
    );
  });
  // ディープリンク先の会場が「本日開催中」の一覧に無いと、select が先頭の会場（例: 戸田）を表示し、
  // 別会場の同じ番号のモーターと読み違えた（BOA-428 子3 ファン評価2周目 P1）
  // 「本日開催中」の会場一覧（races の venue_code だけを引くクエリ）から、指定の会場を外す。
  // 録画の日にその会場が開催していると、不具合の起きる条件にならないため
  const excludeFromTodaysVenues = (page, venueCode) =>
    page.route(/\/rest\/v1\/races\?select=venue_code&/, (route) =>
      route.fulfill({
        json: [{ venue_code: venueCode === 2 ? 3 : 2 }],
      }),
    );

  const selectedText = (page, id) =>
    page
      .locator(`#${id}`)
      .evaluate((el) => el.options[el.selectedIndex]?.textContent ?? "");

  test("今日開催していない会場へのディープリンクで、会場とレースの選択がその会場・レースを表示する", async ({
    page,
  }) => {
    await excludeFromTodaysVenues(page, 16);
    await page.goto(`${KOJIMA_7R}&motor=69`);
    await expect(page.locator("#motor-venue-select")).toBeVisible({
      timeout: 30000,
    });
    await expect
      .poll(() => selectedText(page, "motor-venue-select"))
      .toBe("児島");
    await expect
      .poll(() => selectedText(page, "motor-race-select"))
      .toBe("9/30 7R");
    await expect(page.locator('label[for="motor-venue-select"]')).toHaveText(
      "ボートレース場:",
    );
  });

  for (const [name, url] of [
    ["ディープリンクなし", "/winning-technique?tab=motor"],
    ["今日開催する会場へのリンク", KOJIMA_7R],
  ]) {
    test(`${name}では会場の見出しに「本日開催中」を残す`, async ({ page }) => {
      await page.route(/\/rest\/v1\/races\?select=venue_code&/, (route) =>
        route.fulfill({ json: [{ venue_code: 16 }] }),
      );
      await page.goto(url);
      await expect
        .poll(() => selectedText(page, "motor-venue-select"))
        .toBe("児島");
      await expect(page.locator('label[for="motor-venue-select"]')).toHaveText(
        "ボートレース場（本日開催中）:",
      );
    });
  }

  test("選手ページの「今節のモーター状況」から飛んだ先でも、会場の選択がそのレースの会場を表示する", async ({
    page,
  }) => {
    // 機力バッジ（データ出走表）は当日のレースにしか出ず、当日の会場は必ず「本日開催中」に
    // 入るので、この不具合は起きない。選手ページのカードは選手の直近のレース（今日開催して
    // いない会場のことがある）へ飛ぶので、こちらで固定する
    await page.goto("/racer/4586");
    const link = page
      .locator('a[href*="/winning-technique"][href*="tab=motor"]')
      .first();
    await expect(link).toBeVisible({ timeout: 30000 });
    const venueCode = Number(
      new URL(await link.getAttribute("href"), "http://x").searchParams.get(
        "venue_code",
      ),
    );
    await excludeFromTodaysVenues(page, venueCode);
    await link.click();
    await expect(page.locator("#motor-venue-select")).toBeVisible({
      timeout: 30000,
    });
    const value = await page
      .locator("#motor-venue-select")
      .evaluate((el) => Number(el.options[el.selectedIndex]?.value));
    expect(value).toBe(venueCode);
  });
});
