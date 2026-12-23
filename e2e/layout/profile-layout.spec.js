// /profile の割り付けを守る: 横にはみ出さない・ブロックが縦に重ならない・PC は読み物の1列で1行が長くなりすぎない（2026-12-23）
import { test, expect } from "../fixtures.js";
import { OVERFLOW_TOLERANCE_PX } from "./helpers.js";

test("/profile は横にはみ出さず、ブロックが重ならず、本文の行が長くなりすぎない", async ({
  page,
}) => {
  await page.goto("/profile", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".profile-name")).toBeVisible();
  const m = await page.evaluate(() => {
    const root = document.querySelector(".profile-container");
    const boxes = [...root.children].map((el) => el.getBoundingClientRect());
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      overlaps: boxes.filter((b, i) => i > 0 && b.top < boxes[i - 1].bottom - 1)
        .length,
      textWidth: Math.max(
        ...[...root.querySelectorAll(".profile-section p")].map(
          (p) => p.getBoundingClientRect().width,
        ),
      ),
    };
  });
  expect(m.scrollWidth).toBeLessThanOrEqual(
    m.clientWidth + OVERFLOW_TOLERANCE_PX,
  );
  expect(m.overlaps).toBe(0);
  // 本文 17px で 720px ≒ 42字。これより広いと次の行の頭を追いにくい（目安、根拠なし）
  expect(m.textWidth).toBeLessThanOrEqual(720);
});
