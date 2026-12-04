// /my の足す板の会場（T4c-3 のファン評価 P2）。会場の進入コース別1着率は「☆の会場」でなく「会場のデータ」の
// まとまりに置く（☆が無くても選べるため）。会場の選びは3列の格子で、☆の段に「☆の会場」、残りに「ほかの会場」の見出し
import { test, expect } from "./fixtures.js";

async function openVenuePick(page, venues) {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript((venues) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-user:favorites:v1", JSON.stringify({ racers: [], venues }));
  }, venues);
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await page.locator(".my-dashboard__add-top").click({ timeout: 20000 });
  return page.getByRole("dialog");
}

test("会場の進入コース別1着率は「会場のデータ」のまとまりにあり、「☆の会場」の下に無い", async ({ page }) => {
  const dialog = await openVenuePick(page, []);
  const section = (name) => dialog.locator("section", { has: page.getByRole("heading", { name, exact: true }) });
  await expect(section("会場のデータ").locator("[data-card='venue.courseFirstRate']")).toHaveCount(1);
  await expect(section("☆の会場").locator("[data-card='venue.courseFirstRate']")).toHaveCount(0);
});

test("会場の選びは3列の格子で、☆の段に「☆の会場」、残りに「ほかの会場」の見出し", async ({ page }) => {
  const dialog = await openVenuePick(page, [12, 2]);
  await dialog.locator("[data-card='venue.courseFirstRate']").click();
  await expect(dialog.getByRole("heading", { name: "☆の会場", exact: true })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "ほかの会場", exact: true })).toBeVisible();
  const others = dialog.locator(".my-add-sheet__venue-grid").last().locator("button");
  await expect(others).toHaveCount(22);
  const ys = await Promise.all([0, 1, 2, 3].map(async (i) => Math.round((await others.nth(i).boundingBox()).y)));
  expect(ys[0]).toBe(ys[1]);
  expect(ys[1]).toBe(ys[2]);
  expect(ys[3]).toBeGreaterThan(ys[2]);
});

test("会場の選びに入ると「‹ 戻る」が見え、格子が長くても板の見出しと ✕ は見えたまま", async ({ page }) => {
  const dialog = await openVenuePick(page, [12, 2]);
  await dialog.locator("[data-card='venue.courseFirstRate']").click();
  await expect(dialog.locator(".my-add-sheet__back")).toBeInViewport();
  await dialog.getByRole("button", { name: /大村/ }).scrollIntoViewIfNeeded();
  await expect(dialog.locator(".my-add-sheet__close")).toBeInViewport();
  await expect(dialog.locator("#my-add-sheet-title")).toBeInViewport();
});
