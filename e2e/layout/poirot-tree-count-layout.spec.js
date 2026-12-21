// /poirot の V1 の説明の木の本数が、図・解説と同じ（学習の設定 scripts/ml/train_rf.py の n_estimators=100）
// （2026-12-16 の審査: タブの下の説明が「600本」、図と解説が「100本」で食い違っていた。600→100 は BOA-104 で学習の側だけ変わり、説明が残った）
import { test, expect } from "../fixtures.js";

test.describe("/poirot の木の本数（2026-12-16）", () => {
  test("V1 の説明の本数が図の「N本の木の多数決」と同じ", async ({ page }) => {
    await page.goto("/poirot", { waitUntil: "domcontentloaded" });
    const desc = page.locator(".poirot-model-desc");
    await expect(desc).toBeVisible({ timeout: 30000 });
    const diagram = page.locator("svg text", { hasText: "本の木の多数決" }).first();
    await expect(diagram).toBeAttached({ timeout: 30000 });
    const inDiagram = (await diagram.textContent()).match(/(\d+)本の木/)?.[1];
    const inDesc = (await desc.textContent()).match(/(\d+)本の決定木/)?.[1];
    expect(inDiagram, "図の本数").toBeTruthy();
    expect(inDesc, "説明の本数").toBe(inDiagram);
  });
});
