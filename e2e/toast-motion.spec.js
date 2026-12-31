import { test, expect } from "./fixtures.js";

// 知らせ（トースト）の出入りの動きは CSS（Toast.css）。出る・消える時の動きと、消えた後に画面から外れること
test.use({ viewport: { width: 375, height: 812 } });

async function showToast(page) {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/racer/3941");
  await page.locator(".favorite-star-button").click();
  return page.getByRole("status");
}

for (const [motion, enter, leave] of [
  ["no-preference", "app-toast-in", "app-toast-out"],
  ["reduce", "app-toast-fade-in", "app-toast-fade-out"],
]) {
  test(`prefers-reduced-motion: ${motion} の端末の知らせは、${enter} で出て ${leave} で消える`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.addInitScript(() => {
      window.toastAnimations = [];
      document.addEventListener("animationstart", (e) => {
        if (e.animationName.startsWith("app-toast")) window.toastAnimations.push(e.animationName);
      }, true);
    });
    const toast = await showToast(page);
    await expect(toast).toContainText("お気に入りに追加した");
    await expect(toast).toHaveCount(0, { timeout: 8000 });
    expect(await page.evaluate(() => window.toastAnimations)).toEqual([enter, leave]);
  });
}
