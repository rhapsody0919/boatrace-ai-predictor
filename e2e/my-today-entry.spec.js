// /my の今日のボードの行から、同じ /my のレースボードを開く（R1b の2、docs/design/my-dashboard/race-board.md §2 の入口）。
// 締切が近いレース・気になるレースの行は /my?race= を指し、押すとレースのタブに替わる（先に「今日」のタブを押していても）。
// トップの締切が近いレースは今までどおりレース詳細を指す
import { test, expect, e2eTodayJST } from "./fixtures.js";

// 録画の日（撮り直すたびに変わる）の日付は、各 test の中（実行時）で e2eTodayJST() から取る。
// module の頭で取ると、試験の一覧を集める段（録画を取り出す前）で録画の時刻を読みに行って落ちる
const KEY = "boatai-user:layout:my";
const partOf = (page, title) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: title }) });

test("締切が近いレースの行は /my?race= を指し、押すとレースのタブで開く", async ({ page }) => {
  const DATE = e2eTodayJST();
  await page.addInitScript((KEY) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.upcomingDeadline" }] }));
  }, KEY);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "今日" }).click();
  const link = partOf(page, "締切が近いレース").locator(".upcoming-deadline__link").first();
  await expect(link).toHaveAttribute("href", new RegExp(`^/my\\?race=${DATE}-\\d{2}-\\d{2}$`), { timeout: 20000 });
  // 札（崩れやすい・アラート）が出る行の下に、予測の断りを置く
  await expect(page.getByTestId("my-upcoming-disclaimer")).toContainText("結果を保証するものではありません");
  const href = await link.getAttribute("href");
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${href.replace("?", "\\?")}$`));
  await expect(page.getByRole("tab", { name: "レース" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("my-race-board")).toHaveAttribute("data-race-id", href.split("=")[1]);
});

test("気になるレースの行は /my?race= を指す", async ({ page }) => {
  const DATE = e2eTodayJST();
  await page.addInitScript(({ KEY, DATE }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "my", items: [{ card: "race.pins", params: { raceIds: [`${DATE}-12-12`] } }] }));
  }, { KEY, DATE });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(partOf(page, "気になるレース").locator(".my-pins__row")).toHaveAttribute("href", `/my?race=${DATE}-12-12`, { timeout: 20000 });
});

test("トップの締切が近いレースは今までどおりレース詳細を指す", async ({ page }) => {
  const DATE = e2eTodayJST();
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const link = page.locator("section.upcoming-deadline .upcoming-deadline__link").first();
  await expect(link).toHaveAttribute("href", new RegExp(`^/race/${DATE}-\\d{2}-\\d{2}$`), { timeout: 20000 });
});
