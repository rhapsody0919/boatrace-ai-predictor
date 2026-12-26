// 記事の4列までの表が 375px の幅に収まり、右の列が画面の外に隠れないことを守る（BlogPost.css の表）
import { test, expect } from "../fixtures.js";
import { OVERFLOW_TOLERANCE_PX } from "./helpers.js";

// 4列の表を持つ記事。まくりと差し（文の列が多い）・初心者ガイド・江戸川（数字の列）
const SLUGS = [
  "boatrace-makuri-sashi-guide",
  "beginners-start-guide",
  "edogawa-nige-technique-share",
];

for (const slug of SLUGS) {
  test(`/blog/${slug} の4列までの表が 375px に収まる @blog`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`/blog/${slug}`, { waitUntil: "domcontentloaded" });
    const tables = page.locator(".blog-post-content table");
    await expect(tables.first()).toBeVisible();
    const sizes = await tables.evaluateAll((elements) =>
      elements
        .filter((table) => table.rows[0].cells.length <= 4)
        .map((table) => ({
          columns: table.rows[0].cells.length,
          scrollWidth: table.scrollWidth,
          clientWidth: table.clientWidth,
          right: table.getBoundingClientRect().right,
        })),
    );
    // 4列の表が記事から消えると何も確かめなくなる
    expect(sizes.map((s) => s.columns)).toContain(4);
    for (const size of sizes) {
      expect(size.scrollWidth, JSON.stringify(size)).toBeLessThanOrEqual(
        size.clientWidth + OVERFLOW_TOLERANCE_PX,
      );
      expect(size.right, JSON.stringify(size)).toBeLessThanOrEqual(
        375 + OVERFLOW_TOLERANCE_PX,
      );
    }
  });
}
