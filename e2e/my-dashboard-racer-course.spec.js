// /my の「選手の進入コース別成績（公式）」（T4b、spec §2・plan §3）。選手ページの節と同じ部品・同じ取りで、
// 同じ見出し（期の数）と同じコース別の値が出る。「詳しく →」はその選手のページの同じ節
import { test, expect } from "./fixtures.js";

const sectionOf = (page) => page.locator(".racer-official-block--bars").first();

test("選手の進入コース別成績が選手ページの節と同じ値で出る", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:my", JSON.stringify({ version: 1, scene: "my", items: [{ card: "racer.courseStats", params: { racerId: 4320 } }] }));
  });
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  const part = page.locator(".my-part");
  await expect(part.locator(".my-part__more")).toHaveAttribute("href", "/racer/4320#racer-course-section");
  await expect(sectionOf(page)).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".my-racer-course__who")).toHaveText(/（4320）$/);
  // 部品の枠の中に節の枠を重ねない
  expect(await sectionOf(page).evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("0px");
  const mine = (await sectionOf(page).innerText()).replace(/\s+/g, " ").trim();

  await page.goto("/racer/4320", { waitUntil: "domcontentloaded" });
  await expect(sectionOf(page)).toBeVisible({ timeout: 30000 });
  // 選手ページの節には公開（T6）から「＋マイボードに足す」のボタンが入る。/my の部品には無いので、ボタンだけ隠して節の中身を比べる
  await sectionOf(page).locator(".my-add-part").evaluateAll((els) => els.forEach((el) => { el.style.display = "none"; }));
  const theirs = (await sectionOf(page).innerText()).replace(/\s+/g, " ").trim();
  expect(mine).toBe(theirs);
});

test("選手名の行が出て、名前を取れないときも登録番号で誰の成績かを示す", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:layout:my", JSON.stringify({ version: 1, scene: "my", items: [{ card: "racer.courseStats", params: { racerId: 4320 } }] }));
  });
  await page.route("**/rest/v1/racer_profiles*", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(sectionOf(page)).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".my-racer-course__who")).toHaveText("登録番号 4320");
});
