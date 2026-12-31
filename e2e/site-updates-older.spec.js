import { test, expect } from "./fixtures.js";
import { SITE_UPDATES_RECENT } from "../src/data/siteUpdatesRecent.js";

// /updates の古い月は本体の JS に入れず、開いてから読む
const CHUNK = /\/siteUpdates[-.][^/]*js$/;
const month = (page, label) => page.getByRole("heading", { level: 2, name: label });

// 画面は今日までの件だけを出すので、時計を最新の件の日に置く
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${SITE_UPDATES_RECENT[0].date}T12:00:00+09:00`));
  expect(process.env.E2E_SERVE, "塊の名は build の束の物（E2E_SERVE=preview で回す）").toBe("preview");
});

test("新しい件を先に出し、古い月は届いてから足す", async ({ page }) => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  await page.route(CHUNK, async (route) => {
    await gate;
    await route.fallback();
  });
  await page.goto("/updates", { waitUntil: "commit" });
  await expect(month(page, "2026年12月")).toBeVisible();
  await expect(month(page, "2026年10月")).toHaveCount(0);
  release();
  await expect(month(page, "2026年10月")).toBeVisible();
  await expect(month(page, "2026年12月")).toHaveCount(1);
});

test("古い月が取れない時は、新しい件を残して失敗と再読み込みを出す", async ({ page }) => {
  let fail = true;
  await page.route(CHUNK, (route) => (fail ? route.fulfill({ status: 404, body: "not found" }) : route.fallback()));
  await page.goto("/updates");
  const error = page.getByRole("alert");
  await expect(error).toContainText("前の月のお知らせを読み込めませんでした");
  await expect(month(page, "2026年12月")).toBeVisible();
  fail = false;
  await error.getByRole("button").click();
  await expect(month(page, "2026年10月")).toBeVisible();
});
