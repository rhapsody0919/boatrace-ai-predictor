import { test, expect } from "./fixtures.js";

/**
 * /my の今日のデータ一覧の3部品（逃げが堅い・まくりが利く・逃がしやすい選手）。中身は /today の節と同じ部品で、ここでは
 * 「足す板に出て（ja）既定の並びに入らない・最初は3枚で残りは「もっと見る」・集計期間が出る・朝の未公開と取得の失敗を分けて出す」を見る。
 * 日付は録画のある生成済みの日に時計を固定する（today-nigashi-boat2.spec.js と同じ 2026-09-22）
 */
test.describe.configure({ timeout: 120_000 });

const NOW = new Date("2026-09-22T03:00:00Z"); // JST 12:00
const KEY = "boatai-user:layout:my";

const seed = (page, cards) =>
  page.addInitScript(([k, c]) => localStorage.setItem(k, JSON.stringify({ version: 1, scene: "my", items: c.map((card) => ({ card })) })), [KEY, cards]);

async function open(page, cards) {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-language", "ja");
  });
  if (cards) await seed(page, cards);
  await page.goto("/my");
}

test("足す板に今日のデータ一覧の3部品が出て（ja）、足すと板に載り、既定の並びには入らない", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("my-digest-nige")).toHaveCount(0);
  await page.getByRole("button", { name: /パネル/ }).first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: "今日のデータ一覧" })).toBeVisible();
  for (const name of ["今日、逃げが堅い選手", "今日、まくりが利く選手", "今日、逃がしやすい選手"]) {
    await expect(sheet.getByRole("button", { name: new RegExp(name) })).toBeVisible();
  }
  await sheet.getByRole("button", { name: /今日、逃げが堅い選手/ }).click();
  await sheet.getByRole("button", { name: "決定" }).click(); // 足すも下書き→決定（2026-12-22）
  await expect(page.locator("section.my-part", { hasText: "今日、逃げが堅い選手" }).getByTestId("my-digest-nige")).toBeVisible({ timeout: 30000 });
});

test("最初は3枚で残りは「もっと見る」。集計期間が出て、まくり・逃がしも同じ", async ({ page }) => {
  await open(page, ["my.digestNige", "my.digestMakuri", "my.digestNigashi"]);
  const nige = page.getByTestId("my-digest-nige");
  await expect(nige.locator(".digest-card").first()).toBeVisible({ timeout: 30000 });
  await expect(nige.locator(".digest-card")).toHaveCount(3);
  await expect(nige.getByRole("button", { name: /もっと見る \(残り\d+件\)/ })).toBeVisible();
  await expect(nige.locator(".my-digest__window")).toContainText("集計期間");
  await nige.getByRole("button", { name: /もっと見る/ }).click();
  expect(await nige.locator(".digest-card").count()).toBeGreaterThan(3);
  const makuri = page.getByTestId("my-digest-makuri");
  await expect(makuri.locator(".digest-card").first()).toBeVisible({ timeout: 30000 });
  expect(await makuri.locator(".digest-card").count()).toBeLessThanOrEqual(3);
  await expect(page.getByTestId("my-digest-nigashi").locator(".digest-card").first()).toBeVisible({ timeout: 30000 });
});

test("朝の未公開は「該当0件」と分けた文で出す", async ({ page }) => {
  await page.route("**/rest/v1/morning_digest_days*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/morning_digest_rows*", (route) => route.fulfill({ json: [] }));
  await open(page, ["my.digestNige"]);
  await expect(page.getByText("今日の分は、毎朝5時30分ごろから順に公開します")).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("本日、条件に該当するレースはありません")).toHaveCount(0);
});

test("取得の失敗は部品の中で出し、ほかの部品を止めない", async ({ page }) => {
  await page.route("**/rest/v1/morning_digest_days*", (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
  await open(page, ["my.digestNige", "my.upcomingDeadline"]);
  await expect(page.getByText("本日のデータ一覧を読み込めませんでした")).toBeVisible({ timeout: 30000 });
  await expect(page.locator("section.my-part", { hasText: "締切が近いレース" })).toBeVisible();
});
