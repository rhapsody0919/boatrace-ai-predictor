import { test, expect } from "./fixtures.js";

/**
 * 運営者プロフィール（/profile）に運営の法人の名が出ることの固定（オーナー 2026-12-23「法人の名前だけでよい」）。
 *
 * - 見出しの下に「運営: 株式会社アーティス」の1行。法人の名は固有名詞なのでブラウザの翻訳に訳させない
 * - 今の紹介（らぷそでぃ の名と自己紹介）は残す
 * - index.html の Organization の JSON-LD に同じ字の legalName。所在地・電話・メールは足さない
 */

const COMPANY = "株式会社アーティス";

test.describe("運営者プロフィールの運営の法人の名", () => {
  test("見出しの下に法人の名の1行が出て、今の紹介は残る", async ({ page }) => {
    await page.goto("/profile", { waitUntil: "domcontentloaded" });
    const operator = page.locator(".profile-header .profile-operator");
    await expect(operator).toHaveText(`運営: ${COMPANY}`);
    await expect(operator.locator('[translate="no"]')).toHaveText(COMPANY);
    await expect(page.locator(".profile-name")).toHaveText("らぷそでぃ");
  });

  test("Organization の JSON-LD に同じ字の legalName があり、所在地・連絡先は無い", async ({
    page,
  }) => {
    await page.goto("/profile", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".profile-header h1")).toBeVisible();
    const orgs = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((ss) =>
        ss
          .map((s) => JSON.parse(s.textContent))
          .filter((x) => x["@type"] === "Organization"),
      );
    expect(orgs).toHaveLength(1);
    expect(orgs[0].name).toBe("龍神レーダー");
    expect(orgs[0].legalName).toBe(COMPANY);
    for (const key of ["address", "telephone", "email", "founder"]) {
      expect(orgs[0]).not.toHaveProperty(key);
    }
  });
});
