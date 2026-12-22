// /my の＋パネルの一括の足し引き（箱で選んで下の帯の「決定」で1回保存、「すべて選ぶ」「すべて外す」、元に戻すで足しも外しも1回で戻る）
import { test, expect } from "./fixtures.js";

const sheet = (page) => page.getByRole("dialog");
const box = (page, name) => sheet(page).getByRole("checkbox", { name });
// 箱は見えない input を隠した label（44px）を押す。利用者が押すのと同じ所
const pick = (page, name) => box(page, name).locator("xpath=ancestor::label").click();
const bar = (page) => sheet(page).locator(".my-add-sheet__bar");

async function openSheet(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "＋ パネル", exact: true }).click();
  await expect(sheet(page)).toBeVisible({ timeout: 20000 });
}

for (const width of [375, 1440]) {
  test(`${width}px: 箱で選んだ分は決定まで保存されず、決定で1回に足せて、元に戻すで戻る`, async ({ page }) => {
    await openSheet(page, width);
    const layoutOf = () => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.includes("layout")).map(([k, v]) => `${k}=${v}`).join("|"));
    const before = await layoutOf();
    await pick(page, "今日の会場の傾向");
    await pick(page, "今日、逃げが堅い選手");
    await expect(bar(page)).toContainText("足す 2");
    expect(await layoutOf()).toBe(before); // 決定まで書かない
    await bar(page).getByRole("button", { name: "決定" }).click();
    const toast = page.getByRole("status").filter({ hasText: "ボードを変えた" });
    await expect(toast).toContainText("足す 2");
    expect(await layoutOf()).not.toBe(before);
    await toast.getByRole("button", { name: "元に戻す" }).click();
    expect(await layoutOf()).toBe(before); // 足した2つが1回で戻る
  });
}

test("まとまりの「すべて選ぶ」は入っていない部品を全部選び、もう一度押すと選びをやめる。入っている部品に箱は出ない", async ({ page }) => {
  await openSheet(page, 375);
  const today = sheet(page).locator("section").filter({ has: page.getByRole("heading", { name: "今日のデータ一覧", exact: true }) });
  await expect(box(page, "締切が近いレース")).toHaveCount(0);
  await expect(sheet(page).getByRole("button", { name: /締切が近いレース/ })).toContainText("✓ 入っている");
  await today.getByRole("button", { name: "すべて選ぶ" }).click();
  const n = await today.getByRole("checkbox").count();
  expect(n).toBeGreaterThan(1);
  await expect(bar(page)).toContainText(`足す ${n}`);
  await today.getByRole("button", { name: "選びをやめる" }).click();
  await expect(bar(page)).toHaveCount(0);
});

test("「すべて外す」は上の並びの全部を外す予定にし、「すべて戻す」で戻る。決定で外れる", async ({ page }) => {
  await openSheet(page, 375);
  const rows = sheet(page).getByTestId("my-add-board").locator("li");
  const n = await rows.count();
  await sheet(page).getByRole("button", { name: "すべて外す" }).click();
  await expect(bar(page)).toContainText(`外す ${n}`);
  await sheet(page).getByRole("button", { name: "すべて戻す" }).click();
  await expect(bar(page)).toHaveCount(0);
  await sheet(page).getByRole("button", { name: "すべて外す" }).click();
  await bar(page).getByRole("button", { name: "決定" }).click();
  await expect(page.getByRole("status").filter({ hasText: "ボードを変えた" })).toContainText(`外す ${n}`);
});

test("足すと外すと並べ替えは同じ帯の合計で出る。箱と文字リンクと決定は44px以上の押す所", async ({ page }) => {
  await openSheet(page, 375);
  await pick(page, "今日の会場の傾向");
  await sheet(page).getByTestId("my-add-board").getByRole("button", { name: "外す", exact: true }).first().click();
  await expect(bar(page)).toContainText("足す 1");
  await expect(bar(page)).toContainText("外す 1");
  const heights = await Promise.all([
    bar(page).getByRole("button", { name: "決定" }).boundingBox(),
    sheet(page).getByRole("button", { name: "すべて外す" }).boundingBox(),
    box(page, "今日、逃げが堅い選手").locator("xpath=ancestor::label").boundingBox(),
  ]);
  for (const b of heights) expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
});
