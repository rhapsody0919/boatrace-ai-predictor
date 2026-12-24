// /my の＋パネルの「自分好みのダッシュボードを作ろう」（軸派・穴狙い派・推し活選手派・推し会場派。docs/design/my-dashboard/sets.md）
import { test, expect } from "./fixtures.js";

const sheet = (page) => page.getByRole("dialog");
const bar = (page) => sheet(page).locator(".my-add-sheet__bar");
const card = (page, name) => sheet(page).locator(".my-add-sets__card").filter({ hasText: name });

const go = (page) => sheet(page).getByTestId("my-set-preview").getByRole("button", { name: /足す予定に入れる/ });

async function openSheet(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "＋ パネル", exact: true }).click();
  await expect(sheet(page)).toBeVisible({ timeout: 20000 });
}
const stored = (page, key) => page.evaluate((k) => Object.entries(localStorage).filter(([n]) => n.includes(k)).map(([n, v]) => `${n}=${v}`).join("|"), key);

for (const width of [375, 1440]) {
  test(`${width}px: 穴狙い派は入っていない部品だけを足す予定に入れ、決定まで保存せず、決定で1回に足せて、元に戻すで戻る`, async ({ page }) => {
    await openSheet(page, width);
    await expect(sheet(page).getByRole("heading", { name: "自分好みのダッシュボードを作ろう" })).toBeVisible();
    await expect(sheet(page).locator(".my-add-sets__card")).toHaveCount(4);
    const before = await stored(page, "layout");
    await expect(card(page, "穴狙い派")).toContainText("3つのパネル"); // 帯の「足す 3」と同じ数
    await card(page, "穴狙い派").click();
    // 押すと、できるボード（5つの部品。もう入っている2つは「入っている」）を見せる。まだ足す予定には入らない
    const rows = sheet(page).getByTestId("my-set-preview").locator("[data-card]");
    await expect(rows).toHaveCount(5);
    await expect(rows.filter({ hasText: "✓ 入っている" })).toHaveCount(2);
    await expect(bar(page)).toHaveCount(0);
    await go(page).click();
    await expect(card(page, "穴狙い派")).toHaveAttribute("aria-pressed", "true"); // 入れた印
    await card(page, "穴狙い派").click(); // もう一度押すと取り消せる
    await expect(bar(page)).toHaveCount(0);
    await card(page, "穴狙い派").click();
    await go(page).click();
    // 既定の6つに「イン崩れ注意度」「締切が近いレース」が入っているので、残りの3つ
    await expect(bar(page)).toContainText("足す 3");
    expect(await stored(page, "layout")).toBe(before);
    await bar(page).getByRole("button", { name: "決定" }).click();
    const toast = page.getByRole("status").filter({ hasText: "ボードを変えた" });
    await expect(toast).toContainText("足す 3");
    expect(await stored(page, "layout")).not.toBe(before);
    await toast.getByRole("button", { name: "元に戻す" }).click();
    expect(await stored(page, "layout")).toBe(before);
  });
}

test("推し会場派は会場を1つ選ぶと5つが足す予定に入り、☆は決定のときに付く", async ({ page }) => {
  await openSheet(page, 375);
  await card(page, "推し会場派").click();
  await sheet(page).getByRole("button", { name: "住之江", exact: true }).click();
  await go(page).click();
  await expect(bar(page)).toContainText("足す 5");
  expect(await stored(page, "favorites")).not.toContain("12");
  await bar(page).getByRole("button", { name: "決定" }).click();
  await expect(page.getByRole("status").filter({ hasText: "ボードを変えた" })).toContainText("足す 5");
  expect(await stored(page, "favorites")).toContain('"venues":[12]');
});

test("やめるで、セットで入れた足す予定と☆は消える", async ({ page }) => {
  await openSheet(page, 375);
  await card(page, "推し会場派").click();
  await sheet(page).getByRole("button", { name: "住之江", exact: true }).click();
  await go(page).click();
  await bar(page).getByRole("button", { name: "やめる" }).click();
  await expect(bar(page)).toHaveCount(0);
  expect(await stored(page, "favorites")).not.toContain("12");
});

test("2つのセットを入れても数が合い、片方を取り消してももう片方が要る部品は残る。一覧の段では下の帯を隠す", async ({ page }) => {
  await openSheet(page, 375);
  await card(page, "軸派").click();
  await expect(bar(page)).toHaveCount(0); // 一覧の段は主ボタンだけ（帯が重ならない）
  await expect(go(page)).toContainText("（2つ）");
  await go(page).click();
  await expect(bar(page)).toContainText("足す 2");
  await card(page, "穴狙い派").click();
  await expect(go(page)).toContainText("（2つ）"); // 軸派で足す予定に入れた「今日の会場の傾向」は数えない
  await go(page).click();
  await expect(bar(page)).toContainText("足す 4");
  await card(page, "軸派").click(); // 軸派を取り消す: 軸派だけが足した部品は消え、穴狙い派も要る部品は残る
  await expect(bar(page)).toContainText("足す 3");
});
