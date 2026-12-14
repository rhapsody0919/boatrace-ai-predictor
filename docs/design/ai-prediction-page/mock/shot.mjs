import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch();
for (const theme of ["light", "dark"]) {
  for (const [w, h] of [[375, 800], [1440, 900]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto("file://" + path.join(dir, "mock.html"));
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.screenshot({ path: path.join(dir, `mock-${theme}-${w}.png`), fullPage: true });
    await page.close();
  }
}
await browser.close();
