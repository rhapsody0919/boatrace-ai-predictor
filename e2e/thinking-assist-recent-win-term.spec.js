import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

/**
 * 思考アシストの深掘りの「直近30走の1着率」の「?」は、値の意味（前日までの直近30走で1着だった割合）だけを出し、
 * 「調子が良い」とは言わない。直近N走の1着率は次の走を当てない（docs/knowledge/stat-findings.md「1着率の線で『調子』を言わない」）。
 * 例のレース（2026-10-06 徳山10R）の1号艇は直近30走の1着率を持つので、深掘りにこの行が出る
 */

test.use({ viewport: { width: 375, height: 812 } });

test("直近30走の1着率の「?」は割合の意味だけで、「調子」と言わない", async ({
  page,
}) => {
  await routeThinkingAssistV16(page);
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({
    timeout: 20000,
  });
  await page.getByRole("button", { name: /^1号艇\s/ }).click();
  await page.getByRole("button", { name: "直近30走の1着率とは" }).click();
  const dialog = page.getByRole("dialog", { name: "直近30走の1着率" });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText("前日までの直近30走で1着だった割合"),
  ).toBeVisible();
  await expect(dialog).not.toContainText("調子");
});
