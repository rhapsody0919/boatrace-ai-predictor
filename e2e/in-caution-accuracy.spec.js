import { test, expect } from "./fixtures.js";

/**
 * /accuracy と /winning-technique?tab=volatility のイン崩れ注意度の実績（BOA-822 task 24。2026-11-30 オーナー承認の v12）。
 * DB に依存しないよう accuracy_cache を差し替える。
 *   - 公開前: 「公開後」は押せず、公開前の検証を出す。区分は崩れやすい→堅め、件数・1着率・イン飛び・全レースとの差・内訳の棒
 *   - 公開直後: 公開後の区分が30件にそろうまで既定は公開前の検証。公開後は30件未満の区分は件数だけ、公開からの日数は「?」
 *   - /winning-technique のタブのラベルと中身もフラグで切り替わる。2026-11-27 に公開し、?caution=0 でも新しい中身
 */

const PRE = {
  from: "2025-06-01",
  to: "2026-10-10",
  // 1着（n − nonWin）＋2着＋3着＋イン飛び（out3）＝n（夜の集計の着順の内訳、#3863）
  base: { n: 75295, nonWin: 34194, second: 14065, third: 8416, out3: 11713 },
  byLevel: {
    low: { n: 21027, nonWin: 5716, second: 3100, third: 1300, out3: 1316 },
    mid: { n: 32169, nonWin: 13962, second: 6500, third: 4200, out3: 3262 },
    high: { n: 22071, nonWin: 14503, second: 4460, third: 2913, out3: 7130 },
  },
  sparse: { n: 28, nonWin: 13, second: 5, third: 3, out3: 5 },
};
const POST = {
  from: "2026-10-20",
  through: "2026-10-22",
  base: { n: 400, nonWin: 180 },
  byLevel: {
    low: { n: 120, nonWin: 30 },
    mid: { n: 251, nonWin: 110 },
    high: { n: 29, nonWin: 20 },
  },
};
const accuracy = (postlaunch) => ({
  calculatedAt: "2026-10-17T17:40:00Z",
  def: "gapband-r-v1",
  prelaunch: PRE,
  postlaunch,
});

async function routeAccuracy(page, data) {
  await page.addInitScript(() => localStorage.setItem("boatai-language", "ja"));
  await page.route("**/rest/v1/accuracy_cache*", (route) => {
    const url = route.request().url();
    return route.fulfill({
      status: 200,
      json: url.includes("in_caution_accuracy") ? [{ data }] : [],
    });
  });
}

const rowTexts = (page) =>
  page
    .locator(".ica-row")
    .evaluateAll((rows) =>
      rows.map((r) => r.innerText.replace(/\s+/g, " ").trim()),
    );

test.describe("イン崩れ注意度の段ごとの実績（BOA-822、?caution=1）", () => {
  test("公開前: 公開後は押せず、公開前の検証の3段を崩れやすい→堅めの順に出す", async ({
    page,
  }) => {
    await routeAccuracy(page, accuracy(null));
    await page.goto("/accuracy?caution=1");
    const chart = page.locator(".ica");
    await expect(chart.locator(".ica-row")).toHaveCount(3, { timeout: 20000 });
    await expect(chart.getByRole("button", { name: "公開後" })).toBeDisabled();
    await expect(
      chart.getByRole("button", {
        name: "公開前の検証（2025/6/1〜2026/10/10）",
      }),
    ).toHaveAttribute("aria-pressed", "true");
    // 期間と母数・後出しでないことは1行で出す（オーナー 2026-11-30）
    await expect(page.getByTestId("ica-period")).toContainText(
      "公開前の75,295レースに、その日の朝に分かる材料",
    );
    await expect(chart).toContainText("注意度＝勝率差が同じ帯の過去レースで1号艇が1着を逃した割合。崩れやすい＝55%以上");
    const rows = await rowTexts(page);
    expect(rows[0]).toContain("崩れやすい");
    expect(rows[0]).toContain("22,071レース（全体の29%）");
    expect(rows[0]).toMatch(/1着率\s*34\.3%/);
    expect(rows[0]).toMatch(/イン飛び\s*32\.3%/);
    expect(rows[0]).toContain("全レースより −20.3pt");
    expect(rows[0]).toContain("全レース 1着率 54.6%");
    expect(rows[1]).toContain("中くらい");
    expect(rows[2]).toContain("堅め");
    expect(rows[2]).toMatch(/1着率\s*72\.8%/);
    // 内訳の棒（区分と全レース）
    await expect(chart.locator(".ica-row").first().locator(".icl-stack")).toHaveCount(2);
    // 区分に入らなかったレースの説明（#1606 2周目 P2）は「?」の中
    await chart
      .locator(".ica-card-head")
      .getByRole("button", { name: "用語の説明を見る" })
      .click();
    await expect(page.locator(".term-hint__popover")).toContainText(
      "注意度を出せなかった28レース",
    );
    // 吹き出しは同じ「?」をもう一度押すと閉じる（開いたままだと見出しの「?」に重なる）
    await chart
      .locator(".ica-card-head")
      .getByRole("button", { name: "用語の説明を見る" })
      .click();
    // 旧の展開予測の的中率は出さない
    await expect(page.locator(".turn-accuracy-hero")).toHaveCount(0);
    await expect(
      page.getByText("旧モデルの月別成績アーカイブを見る"),
    ).toBeVisible();
    // 注意度が出る場所（#1606 ファン評価1周目 P2）は見出しの「?」の中。タブの名前は「AI予想」（2026-12-16 に「イン崩れ」から戻した）
    await chart
      .locator(".ica-title-row")
      .getByRole("button", { name: "用語の説明を見る" })
      .click();
    await expect(page.locator(".term-hint__popover")).toContainText(
      "レース詳細の「AI予想」タブ",
    );
  });

  test("公開直後: 区分が30件にそろうまで既定は公開前の検証。公開後は30件未満の区分は件数だけ", async ({
    page,
  }) => {
    await routeAccuracy(page, accuracy(POST));
    await page.goto("/accuracy?caution=1");
    const chart = page.locator(".ica");
    await expect(chart.locator(".ica-row")).toHaveCount(3, { timeout: 20000 });
    // 崩れやすいが29件なので既定は公開前の検証（オーナー 2026-11-30）
    await expect(
      chart.getByRole("button", { name: "公開前の検証（2025/6/1〜2026/10/10）" }),
    ).toHaveAttribute("aria-pressed", "true");
    await chart
      .getByRole("button", { name: "公開後（2026/10/20〜2026/10/22）" })
      .click();
    await expect(page.getByTestId("ica-period")).toContainText("公開から3日・400レース");
    const rows = await rowTexts(page);
    expect(rows[0]).toContain("29レース（少ないので割合は出さない）");
    expect(rows[0]).not.toContain("1着率");
    expect(rows[0]).not.toContain("ぶれ幅");
    // 2着・3着の無い集計は内訳の棒を出さず、1着率だけ
    expect(rows[1]).toMatch(/1着率\s*56\.2%/);
    await expect(chart.locator(".icl-stack")).toHaveCount(0);
    await chart
      .locator(".ica-card-head")
      .getByRole("button", { name: "用語の説明を見る" })
      .click();
    await expect(page.locator(".term-hint__popover")).toContainText(
      "公開から3日。崩れやすい・中くらい・堅めのうち、30レースに届いた区分から割合を出します。",
    );
    // 吹き出しは同じ「?」をもう一度押すと閉じる（Escape では閉じない）
    await chart
      .locator(".ica-card-head")
      .getByRole("button", { name: "用語の説明を見る" })
      .click();
    await chart
      .getByRole("button", { name: "公開前の検証（2025/6/1〜2026/10/10）" })
      .click();
    expect((await rowTexts(page))[0]).toMatch(/1着率\s*34\.3%/);
  });

  test("/winning-technique の volatility タブ: ラベルと中身が段ごとの実績になり、公開の後は ?caution=0 でも同じ", async ({
    page,
  }) => {
    await routeAccuracy(page, accuracy(null));
    await page.goto("/winning-technique?tab=volatility&caution=1");
    await expect(page.locator(".ica .ica-row")).toHaveCount(3, {
      timeout: 20000,
    });
    await expect(page.locator(".analysis-tab-btn.active")).toHaveText(
      "🌪️ イン崩れ注意度の実績",
    );
    await expect(page.getByText("イン崩れ指数の実績について")).toHaveCount(0);

    await page.goto("/winning-technique?tab=volatility&caution=0");
    await expect(page.locator(".analysis-tab-btn.active")).toHaveText(
      "🌪️ イン崩れ注意度の実績",
      { timeout: 20000 },
    );
    await expect(page.locator(".ica .ica-row")).toHaveCount(3);
  });
});

// BOA-822 task 27: 段ごとの実績が画面に入ったら、ページごとに1回 caution_visible（race_id・段なし）
test("計測: /accuracy の段ごとの実績が見えたら1回 caution_visible", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__events = [];
    window.gtag = (...args) => window.__events.push(args);
  });
  await routeAccuracy(page, accuracy(null));
  await page.goto("/accuracy?caution=1");
  await expect(page.locator(".ica .ica-row")).toHaveCount(3, {
    timeout: 20000,
  });
  const visible = () =>
    page.evaluate(() =>
      window.__events
        .filter((e) => e[0] === "event" && e[1] === "caution_visible")
        .map((e) => e[2]),
    );
  await expect.poll(async () => (await visible()).length).toBe(1);
  expect((await visible())[0]).toEqual({ caution_surface: "accuracy" });
});
