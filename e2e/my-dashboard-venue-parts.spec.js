// /my の会場の部品4つ（決まり手・風と1コース1着率・今節のモーター・今節の得点率）の登録。
// 題は訳のキーでなく日本語で会場名つきで出る・「詳しく →」は会場ページの同じ節へ・足す板の「会場のデータ」から選べる・
// 取得の要らない2つ（決まり手の表・風の表）は中身まで出る（今節の2つは取得が要るので、題と枠までを見る）
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:my";
const CARDS = ["venue.technique", "venue.wind", "venue.meetMotors", "venue.meet"];
const TITLES = [
  "多摩川の決まり手の割合（直近1年）",
  "多摩川の風と1コースの1着率",
  "多摩川の今節のモーター",
  "多摩川の今節の得点率と準優ボーダー",
];

async function seed(page, items) {
  await page.addInitScript(({ KEY, items }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items }));
  }, { KEY, items });
}

test("4つの題が会場名つきの日本語で出て、詳しく →は会場ページの同じ節へ飛ぶ", async ({ page }) => {
  await seed(page, CARDS.map((card) => ({ card, params: { venueCode: 5 } })));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-part__title h2")).toHaveText(TITLES, { timeout: 60000 });
  await expect(page.locator(".my-part__title h2", { hasText: "myBoard" })).toHaveCount(0);
  const more = page.locator(".my-part__more");
  await expect(more).toHaveCount(4);
  await expect(more.nth(0)).toHaveAttribute("href", "/venue/5#venue-course-section");
  await expect(more.nth(1)).toHaveAttribute("href", "/venue/5#wind");
  await expect(more.nth(2)).toHaveAttribute("href", "/venue/5#venue-meet-motors");
  await expect(more.nth(3)).toHaveAttribute("href", "/venue/5");
  // 取得の要らない決まり手の表は中身まで出る（逃げ・差し・まくり・まくり差し・抜きの5行）
  await expect(page.getByTestId("venue-technique-table").locator("tbody tr")).toHaveCount(5);
});

test("足す板の「会場のデータ」に4つが並び、会場を選ぶと題に会場名が入って足せる", async ({ page }) => {
  await seed(page, [{ card: "my.formRanking" }]);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.locator(".my-dashboard__add").click();
  const dialog = page.getByRole("dialog");
  for (const card of CARDS) await expect(dialog.locator(`[data-card='${card}']`)).toHaveCount(1);
  await dialog.locator("[data-card='venue.technique']").click();
  await dialog.getByRole("button", { name: /多摩川/ }).first().click();
  await dialog.getByRole("button", { name: "決定" }).click();
  await expect(page.locator(".my-part__title h2").last()).toHaveText("多摩川の決まり手の割合（直近1年）");
});
