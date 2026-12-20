// /my の枠別・コース別で「当地」を押したとき、進入が10走未満の艇も、走数つき・灰の字で率を出す（一覧の決まり。オーナー）。
// 録画の若松9R は当地（2025年12月以降）の進入が6艇とも1〜3走。差は出さない。注は「10走未満は率も出しません」を含まない
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:myRace";

test("当地で進入が少ない艇も率を出し（灰の字）、差は出さず、注は率を隠すと言わない", async ({ page }) => {
  test.slow();
  await page.addInitScript(({ KEY }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.course.stats" }] }));
  }, { KEY });
  await page.goto("/my?race=2026-10-09-20-09", { waitUntil: "domcontentloaded" });
  const part = page.locator("section.my-part").first();
  await expect(part.locator("tbody tr")).toHaveCount(6, { timeout: 60000 });
  await part.getByRole("button", { name: "当地", exact: true }).click();
  const first = part.locator("tbody tr").first();
  // 率の数字（—でない）と、走数と少ない印
  await expect(first.locator("td").first().locator(".six-boat-course-rate")).toHaveText(/^\d+\.\d$/, { timeout: 30000 });
  await expect(first.locator("td").last()).toContainText("⚠");
  await expect(first).toHaveClass(/is-muted/);
  // 進入が少ない行には差の棒（平均との差）を描かない（1走の率 0／100 が大差に見える。ファン評価 P1）。基準の「平均」の文字だけ
  await expect(first.locator("td").first().locator("[class*=\"compare\"]")).toHaveCount(0);
  await expect(first.locator("td").first()).toContainText("平均");
  // 注に「率も出しません」は無い
  await expect(part.locator(".six-boat-course-notes")).not.toContainText("率も出しません");
  await expect(part.locator(".six-boat-course-notes")).toContainText("⚠ の艇は進入数が少なく");
});
