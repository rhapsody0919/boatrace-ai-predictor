import { test, expect } from "./fixtures.js";

/**
 * /my の「この1週間に水神祭を迎えた新人」。水神祭＝デビュー後の初1着（rookie_milestones の first_win）。
 * 録画に無い表なので、取得の応答を作って返す（today-digest-result-line-layout.spec.js と同じ形）。
 * 時計は 2026-09-22 12:00 JST に固定するので、窓は 9/15〜9/21（昨日まで）
 */
test.describe.configure({ timeout: 120_000 });

const NOW = new Date("2026-09-22T03:00:00Z");
const KEY = "boatai-user:layout:my";
const course = { actual_course_1: 1, actual_course_2: 2, actual_course_3: 3, actual_course_4: 4, actual_course_5: 5, actual_course_6: 6 };

const idsOf = (route, column) => {
  const q = new URL(route.request().url()).searchParams.get(column) ?? "";
  return q.replace(/^in\.\(/, "").replace(/\)$/, "").split(",").map((x) => x.replace(/"/g, "")).filter(Boolean);
};

const WEEK = [
  { racer_id: 5601, achieved_on: "2026-09-21", race_id: "2026-09-21-02-05" },
  { racer_id: 5588, achieved_on: "2026-09-19", race_id: "2026-09-19-04-02" },
];
const LATEST = { racer_id: 5571, achieved_on: "2026-09-10", race_id: "2026-09-10-03-07" };

/** milestones: 窓の中の行。latest: 窓より前の1行。取得の表は race_id・racer_id から作る */
async function serve(page, { milestones, latest }) {
  await page.route(/\/rest\/v1\/rookie_milestones\?/, (route) => {
    const isLatest = new URL(route.request().url()).searchParams.has("achieved_on", "lt.2026-09-15");
    return route.fulfill({ json: isLatest ? latest : milestones });
  });
  await page.route(/\/rest\/v1\/races\?/, (route) =>
    route.fulfill({ json: idsOf(route, "race_id").map((id) => ({ race_id: id, venue_code: Number(id.slice(11, 13)), race_number: Number(id.slice(14)) })) }),
  );
  await page.route(/\/rest\/v1\/race_entries\?/, (route) =>
    route.fulfill({
      json: idsOf(route, "race_id").flatMap((id) => {
        const m = [...WEEK, LATEST].find((x) => x.race_id === id);
        return m ? [{ race_id: id, boat_number: 4, racer_id: m.racer_id, player_name: `見本\u3000${m.racer_id}` }] : [];
      }),
    }),
  );
  await page.route(/\/rest\/v1\/race_results\?/, (route) =>
    route.fulfill({ json: idsOf(route, "race_id").map((id) => ({ race_id: id, rank1: 4, winning_technique: id === WEEK[1].race_id ? "恵まれ" : "まくり", ...course })) }),
  );
  await page.route(/\/rest\/v1\/racer_profiles\?/, (route) =>
    route.fulfill({ json: [5601, 5588, 5571].map((id) => ({ racer_id: id, name: `見本${id}`, branch: "福岡", registration_period: "139期" })) }),
  );
}

async function open(page, cards) {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(
    ([k, c]) => {
      localStorage.setItem("boatai:cookie-consent", "rejected");
      localStorage.setItem("boatai-language", "ja");
      if (c) localStorage.setItem(k, JSON.stringify({ version: 1, scene: "my", items: c.map((card) => ({ card })) }));
    },
    [KEY, cards],
  );
  await page.goto("/my");
}

test("足す板の「新人」から足せて（ja）、既定の並びには入らない", async ({ page }) => {
  await serve(page, { milestones: WEEK, latest: [] });
  await open(page, null);
  await expect(page.getByTestId("my-suijinsai")).toHaveCount(0);
  await page.getByRole("button", { name: /パネル/ }).first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: "新人" })).toBeVisible();
  await sheet.getByRole("button", { name: /この1週間に水神祭を迎えた新人/ }).click();
  await sheet.getByRole("button", { name: "決定" }).click(); // 足すも下書き→決定（2026-12-22）
  await expect(page.getByTestId("my-suijinsai")).toBeVisible({ timeout: 30000 });
});

test("いる週: 初1着の新人を新しい日から出し、選手・レースへのリンクと決まり手を添え、絵文字を使わない", async ({ page }) => {
  await serve(page, { milestones: WEEK, latest: [] });
  await open(page, ["my.suijinsai"]);
  const list = page.getByTestId("my-suijinsai-list");
  await expect(list.locator("li")).toHaveCount(2, { timeout: 30000 });
  const first = list.locator("li").first();
  await expect(first).toContainText("見本　5601");
  await expect(first).toContainText("139期・福岡支部");
  await expect(first).toContainText("9/21");
  await expect(first).toContainText("戸田 5R");
  await expect(first).toContainText("4号艇・4コースから、まくりで1着");
  await expect(first.getByRole("link", { name: /見本.5601/ })).toHaveAttribute("href", /\/racer\/5601/);
  await expect(first.getByRole("link", { name: /5R/ })).toHaveAttribute("href", /\/race\/2026-09-21-02-05/);
  // 決まり手が「恵まれ」の行は決まり手を出さない（選手を下げる読みを避ける）
  await expect(list.locator("li").nth(1)).toContainText(/4号艇・4コース(から、|で)1着/);
  await expect(list.locator("li").nth(1)).not.toContainText("恵まれ");
  await expect(page.getByTestId("my-suijinsai")).toContainText("おめでとうございます");
  expect(await page.getByTestId("my-suijinsai").innerText()).not.toMatch(/\p{Extended_Pictographic}/u);
});

test("0人の週: 事実だけの文と、いちばん最近の1人を出す", async ({ page }) => {
  await serve(page, { milestones: [], latest: [LATEST] });
  await open(page, ["my.suijinsai"]);
  await expect(page.getByTestId("my-suijinsai-empty")).toContainText("この1週間は、水神祭を迎えた新人はいません。", { timeout: 30000 });
  await expect(page.getByTestId("my-suijinsai-latest")).toContainText("いちばん最近の水神祭");
  await expect(page.getByTestId("my-suijinsai-latest")).toContainText("見本　5571");
  await expect(page.getByTestId("my-suijinsai")).not.toContainText("待ちましょう");
});

test("取得の失敗は部品の中で出し、ほかの部品を止めない", async ({ page }) => {
  await page.route(/\/rest\/v1\/rookie_milestones\?/, (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
  await open(page, ["my.suijinsai", "my.upcomingDeadline"]);
  await expect(page.getByText("水神祭の新人を読み込めませんでした")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("section.my-part", { hasText: "締切が近いレース" })).toBeVisible();
});
