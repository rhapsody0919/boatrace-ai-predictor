import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures.js";
import { VENUE_SUMMARY_STATS as S } from "../src/data/venueSummaryStats.js";
import { formatSigned } from "../src/pure/dataFormat.js";

/**
 * 会場ページ（/venue/N）の常設の要約2行・title・「この会場の特徴」カード・節のページへの帯（BOA-1189 GS02-b）。
 *
 * - 24場で、見出しの直下に要約2行が出て、title が「{会場}競艇の予想・出走表」で始まる
 * - 全国との比べは字（高い・低い・はっきりしない）でなく差の数字（plan.md §14 V-22、H5 オーナー承認 12/7）。
 *   偶然の幅を超えた差（Bonferroni を通った物、vsNational）はどれかを「?」で示す
 * - カードは直近1年・進入コース別。以前の「過去90日・枠番別の1着率」を同じ画面に並べない
 * - SG・G1・G2 の開催中だけ、節のページへの帯を出す。取得に失敗したら、帯が無いのと区別してエラーを出す
 *
 * 数字は月1回作り直す静的な値なので、期待の文は src/data/venueSummaryStats.js から組む。
 */

const DATE = "2026-09-28";
const n = (x) => x.toLocaleString("en-US");
const r1 = (b) => b.courses[0].rate.toFixed(1);
const nat = `全国（${n(S.national.races)}レース）は${r1(S.national)}%で、差は`;
// 差は表示の桁（1桁）に丸めた値どうしの差（src/utils/venueSummary.js と同じ）
const diff = (a, b) => formatSigned(Number(a.toFixed(1)) - Number(b.toFixed(1)), 1);

// 会場のレース（Edge API の差し替え）。グレード・節タイトルを指定できる
const edgeData = (venue, { grade = null, title = null } = {}) => ({
  generatedAt: `${DATE}T00:00:00Z`,
  updatedAt: `${DATE}T00:00:00Z`,
  races: Array.from({ length: 12 }, (_, i) => i + 1).map((no) => ({
    raceId: `${DATE}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
    venueCode: venue,
    raceNumber: no,
    startTime: "23:00",
    raceGrade: grade,
    raceTitle: title,
    entries: [],
    predictions: {},
    exhibitionData: [],
    result: null,
  })),
});

// 取得のキャッシュ（localStorage）に前の開き方のレースが残らないよう、開くたびに消す
const clearCacheOnLoad = (page) =>
  page.addInitScript(() => {
    try {
      window.localStorage.clear();
    } catch {
      // 保存できない環境では何もしない
    }
  });

async function openVenue(page, venue, options = {}, path = `/venue/${venue}`) {
  await clearCacheOnLoad(page);
  await page.clock.setFixedTime(new Date(`${DATE}T10:00:00+09:00`));
  await page.route("**/api/predictions/**", (route) =>
    route.fulfill({ json: edgeData(venue, options) }),
  );
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".race-card")).toHaveCount(12, { timeout: 20000 });
}

test("24場で要約2行と title が出て、全国との比べは差の数字で書く（BOA-1189、V-22）", async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.route("**/api/predictions/**", (route) =>
    route.fulfill({ json: { generatedAt: null, updatedAt: null, races: [] } }),
  );
  const venueNames = JSON.parse(
    readFileSync(
      new URL("../src/locales/ja/common.json", import.meta.url),
      "utf8",
    ),
  ).venues;
  // 24場を1回の読み込みで回る（アプリ内の移動。1場ずつ読み込み直すと CI で時間が足りない）
  await page.goto("/venue/1", { waitUntil: "domcontentloaded" });
  for (let code = 1; code <= 24; code += 1) {
    const v = S.venues[code];
    const name = venueNames[code];
    await page.evaluate((path) => {
      window.history.pushState({}, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, `/venue/${code}`);
    await expect(page.locator(".venue-race-list-page h1")).toContainText(name);
    const summary = page.getByTestId("venue-summary-lines");
    await expect(summary).toBeVisible({ timeout: 20000 });
    const head = `${name}の直近1年（${S.to.replaceAll("-", "/")}まで、${n(v.races)}レース）、1コースの1着率は${r1(v)}%`;
    const first = summary.locator("p").first();
    // 末尾の「?」は差の読み方と偶然の幅を超えた差の説明（V-22）
    await expect(first).toHaveText(
      `${head}。${nat}${diff(v.courses[0].rate, S.national.courses[0].rate)}pt?`,
    );
    await expect(summary.locator("p").nth(1)).toContainText(
      "逃げ以外の決まり手の上位3つは",
    );
    await expect(page).toHaveTitle(new RegExp(`^${name}競艇の予想・出走表`));
    // h1 の直下（見出しのヘッダーの次の要素）
    expect(
      await summary.evaluate((el) =>
        el.previousElementSibling?.classList.contains("page-header"),
      ),
    ).toBe(true);
  }
});

test("英語でも差の数字で書き、偶然の幅を超えた差は「?」で若松は1コース・多摩川は無しと出し分ける（BOA-1189、V-22）", async ({
  page,
}) => {
  await openVenue(page, 20, {}, "/en/venue/20");
  const summary = page.getByTestId("venue-summary-lines");
  await expect(summary).toContainText(
    `vs. ${r1(S.national)}% nationally (${n(S.national.races)} races), a difference of ${diff(S.venues[20].courses[0].rate, S.national.courses[0].rate)} pts`,
  );
  await expect(summary).not.toContainText(/higher than|lower than|not clear/);
  await summary.locator("button").click();
  await expect(page.getByRole("note")).toContainText("the course-1 1st-place rate");
  await openVenue(page, 5, {}, "/en/venue/5");
  await expect(summary).not.toContainText(/higher than|lower than|not clear/);
  await summary.locator("button").click();
  await expect(page.getByRole("note")).toContainText("no difference remains");
});

test("カードは直近1年・進入コース別で、過去90日の枠番別の1着率を並べない（BOA-1189）", async ({
  page,
}) => {
  await openVenue(page, 22);
  const card = page.locator(".venue-characteristics-card");
  await expect(card).toBeVisible();
  await expect(card.locator("h2")).toContainText("直近1年");
  const v = S.venues[22];
  await expect(page.getByTestId("venue-course-row-1")).toContainText(
    `1コース${r1(v)}%`,
  );
  // 1着の回数は列に出す（福岡の6コースのように30回未満でも、回数で母数の小ささが読める。BOA-1687）
  const c6 = v.courses[5];
  await expect(page.getByTestId("venue-course-row-6")).toContainText(
    `6コース${c6.rate.toFixed(1)}%`,
  );
  await expect(
    page.getByTestId("venue-course-row-6").locator("td").last(),
  ).toHaveText(String(c6.wins));
  // 決まり手の表は全レースのうちの割合（逃げも載せる）
  const table = page.getByTestId("venue-technique-table");
  await expect(table.locator("tbody tr")).toHaveCount(5);
  await expect(table.locator("tbody tr").first()).toContainText(
    `${v.techniques.nige.rate.toFixed(1)}%`,
  );
  // 脚注の母数は「レース」（「走」と書かない）と期間
  const footnote = card.locator(".venue-characteristics-footnote");
  await expect(footnote).toContainText(`${n(v.races)}レース`);
  await expect(footnote).toContainText(S.from.replaceAll("-", "/"));
  await expect(footnote).not.toContainText("走");
  // 全国の値の母数も脚注に書く
  await expect(footnote).toContainText(
    `全国の値は同じ期間の${n(S.national.races)}レース`,
  );
  // もっと詳しくの表に1着率の列を出さない（上の直近1年と期間の違う同じ指標になる）
  const details = page.getByTestId("venue-details");
  await details.waitFor({ state: "attached", timeout: 30000 });
  await details.locator("summary").click();
  await expect(details.locator("thead th")).toHaveCount(3);
  await expect(details.locator("thead")).not.toContainText("1着率");
});

test("SG・G1・G2 の開催中だけ節のページへの帯を出す（BOA-1189）", async ({
  page,
}) => {
  await page.route("**/rest/v1/race_series*", (route) =>
    route.fulfill({
      json: [
        {
          venue_code: 13,
          start_date: "2026-09-25",
          end_date: "2026-09-30",
          total_days: 6,
          class_code: "SG",
          kind: "sg",
          title: null,
          grade: "SG",
        },
      ],
    }),
  );
  await openVenue(page, 13, {
    grade: "SG",
    title: "第７３回ボートレースダービー",
  });
  const banner = page.getByTestId("venue-meet-banner");
  await expect(banner).toBeVisible({ timeout: 20000 });
  await expect(banner).toHaveAttribute("href", "/venue/13/meet/2026-09-25");
  await expect(banner).toContainText("SG 第73回ボートレースダービー 開催中");
  await expect(banner).toContainText("得点率ランキング・勝ち上がり");

  // 英語のページでは言語の接頭辞を付ける
  await openVenue(
    page,
    13,
    { grade: "G2", title: "モーターボート大賞" },
    "/en/venue/13",
  );
  await expect(page.getByTestId("venue-meet-banner")).toHaveAttribute(
    "href",
    "/en/venue/13/meet/2026-09-25",
  );

  // 一般戦・G3 では出さない
  for (const grade of ["ippan", "G3"]) {
    await openVenue(page, 13, { grade, title: "何かの杯" });
    await expect(page.getByTestId("venue-summary-lines")).toBeVisible();
    await expect(page.getByTestId("venue-meet-banner")).toHaveCount(0);
  }
  // 節のページの対象外の節（グランプリ）でも出さない
  await openVenue(page, 13, { grade: "SG", title: "第４１回グランプリ" });
  await expect(page.getByTestId("venue-meet-banner")).toHaveCount(0);
});

test("節の取得に失敗したら、帯が無いのと区別してエラーを出す（BOA-1189）", async ({
  page,
}) => {
  await page.route("**/rest/v1/race_series*", (route) =>
    route.fulfill({ status: 500, json: { message: "boom" } }),
  );
  await openVenue(page, 12, { grade: "G1", title: "高松宮記念" });
  await expect(
    page.getByText("開催中の節のページへの入口を読み込めませんでした。"),
  ).toBeVisible({
    timeout: 20000,
  });
  await expect(page.getByTestId("venue-meet-banner")).toHaveCount(0);
});

for (const width of [375, 768, 1440]) {
  test(`${width}pxで要約・帯・カードが横にはみ出さない（BOA-1189）`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/rest/v1/race_series*", (route) =>
      route.fulfill({
        json: [
          {
            venue_code: 13,
            start_date: "2026-09-25",
            end_date: "2026-09-30",
            total_days: 6,
            class_code: "SG",
            kind: "sg",
            title: null,
            grade: "SG",
          },
        ],
      }),
    );
    await openVenue(page, 13, {
      grade: "SG",
      title: "第７３回ボートレースダービー",
    });
    await expect(page.getByTestId("venue-meet-banner")).toBeVisible({
      timeout: 20000,
    });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    for (const sel of [
      '[data-testid="venue-summary-lines"]',
      '[data-testid="venue-meet-banner"]',
      ".venue-characteristics-card",
    ]) {
      const box = await page.locator(sel).boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
    }
  });
}

test("375pxの英語で、進入コースの表の見出し・値がそれぞれのセルからはみ出さない（BOA-1687）", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await openVenue(page, 22, {}, "/en/venue/22");
  await expect(page.locator('[data-testid^="venue-course-row-"]')).toHaveCount(
    6,
  );
  const overflows = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        ".venue-course-table th, .venue-course-table td",
      ),
    ]
      .filter((el) => el.scrollWidth > el.clientWidth + 0.5)
      .map((el) => el.textContent),
  );
  expect(overflows).toEqual([]);
});

// BOA-1189 ファン評価 P2: 会場の特徴を出走表の上に全部見せると、出走表が本番より約500px 下がった（375px で
// 尼崎の最初のレースカードが 1331px → 1825px）。BOA-1687 で、畳まずに出走表の後へ移した。最初のレースカードは
// 本番（1331px、2026-10-31 のファン評価で測った値）+200px 以内に置く
const PROD_FIRST_CARD_Y_375 = 1331;

test("会場の特徴は出走表の後に畳まずに出す。375px で最初のレースカードが本番+200px 以内（BOA-1687）", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route("**/rest/v1/race_series*", (route) =>
    route.fulfill({
      json: [
        {
          venue_code: 13,
          start_date: "2026-09-25",
          end_date: "2026-09-30",
          total_days: 6,
          class_code: "SG",
          kind: "sg",
          title: null,
          grade: "SG",
        },
      ],
    }),
  );
  await openVenue(page, 13, {
    grade: "SG",
    title: "第７３回ボートレースダービー",
  });
  await expect(page.getByTestId("venue-meet-banner")).toBeVisible({
    timeout: 20000,
  });
  await expect(
    page.locator(".venue-characteristics-card details.collapsible-section"),
  ).toHaveCount(0);
  await expect(page.getByTestId("venue-characteristics-teaser")).toHaveCount(0);

  const firstCardY = await page
    .locator(".race-grid > .race-card")
    .first()
    .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  expect(firstCardY).toBeLessThanOrEqual(PROD_FIRST_CARD_Y_375 + 200);

  await expect(page.getByTestId("venue-course-row-1")).toBeVisible();
  await expect(page.getByTestId("venue-technique-table")).toBeVisible();
  // 直近1年の脚注は、1年の表の直後・過去90日の「もっと詳しく」より上
  const order = await page.evaluate(() => {
    const foot = document.querySelector(".venue-characteristics-footnote");
    const details = document.querySelector('[data-testid="venue-details"]');
    const table = document.querySelector(
      '[data-testid="venue-technique-table"]',
    );
    const before = (a, b) =>
      Boolean(
        a &&
        b &&
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING,
      );
    return {
      tableBeforeFoot: before(table, foot),
      footBeforeDetails: details ? before(foot, details) : null,
    };
  });
  expect(order.tableBeforeFoot).toBe(true);
  if (order.footBeforeDetails !== null)
    expect(order.footBeforeDetails).toBe(true);
});

test("英語の決まり手は用語集どおり「Nige (Escape)」の形で、要約と表でそろう（BOA-1189）", async ({
  page,
}) => {
  await openVenue(page, 20, {}, "/en/venue/20");
  await expect(page.getByTestId("venue-summary-lines")).toContainText(
    "Makuri (Outside sweep)",
  );
  const table = page.getByTestId("venue-technique-table");
  await expect(table).toContainText("Nige (Escape)");
  await expect(table).not.toContainText(/^Escape/);
});
// 2026-11-01 オーナー決定: 2行目の決まり手のどれにも全国の値を添える（ファン評価2周目: 上位がどの会場もまくりで、
// 全国より多いと読まれた）。多い・少ないの字は差の数字に置き換え、偶然の幅を超えた差は「?」へ（plan.md §14 V-22、12/7）
test("要約2行目の決まり手に全国の値と差を添え、偶然の幅を超えた差は「?」で示す（BOA-1189、V-22）", async ({
  page,
}) => {
  const rateOf = (code, slug) =>
    S.venues[code].techniques[slug].rate.toFixed(1);
  const nat = (slug) => S.national.techniques[slug].rate.toFixed(1);
  const d = (code, slug) => diff(S.venues[code].techniques[slug].rate, S.national.techniques[slug].rate);
  // 尼崎: 1コースとまくりは全国との差が偶然の幅を超える（Bonferroni）、まくり差しは超えない
  expect(S.venues[13].vsNational.makuri).toBe("lower");
  expect(S.venues[13].vsNational.makurizashi).toBe(null);
  await openVenue(page, 13);
  const summary = page.getByTestId("venue-summary-lines");
  const second = summary.locator("p").nth(1);
  await expect(second).toContainText(
    `まくり${rateOf(13, "makuri")}%（全国${nat("makuri")}%、差${d(13, "makuri")}pt）`,
  );
  await expect(second).toContainText(
    `差し${rateOf(13, "sashi")}%（全国${nat("sashi")}%、差${d(13, "sashi")}pt）`,
  );
  await expect(second).not.toContainText(/全国より|はっきり/);
  await summary.locator("button").click();
  await expect(page.getByRole("note")).toContainText("この会場では1コースの1着率・まくりです");
  await page.keyboard.press("Escape");
  // 多摩川: 1コースも上位3つの決まり手も、偶然の幅を超えた差が無い
  expect(S.venues[5].vsNational.course1).toBe(null);
  expect(S.venues[5].vsNational.makuri).toBe(null);
  expect(S.venues[5].vsNational.makurizashi).toBe(null);
  await openVenue(page, 5);
  await expect(summary.locator("p").nth(1)).toContainText(`（全国${nat("makuri")}%、差`);
  await expect(summary).not.toContainText(/全国より(多い|少ない|高い|低い)|はっきり/);
  await summary.locator("button").click();
  await expect(page.getByRole("note")).toContainText("偶然のぶれでは説明しにくい差はありません");
});

test("1440pxで進入コースの表が横に広がりすぎない（720px 以内、BOA-1687）", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openVenue(page, 13);
  const table = page.getByTestId("venue-course-table");
  await expect(table).toBeVisible();
  const width = await table.evaluate((el) => el.getBoundingClientRect().width);
  expect(width).toBeLessThanOrEqual(720);
});
