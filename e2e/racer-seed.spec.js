import { test, expect } from "./fixtures.js";
import { racerRawBodyHtml } from "../src/pure/racerRawBody.js";
import { buildRacerSeed, RACER_SEED_ELEMENT_ID, serializeRacerSeed } from "../src/pure/racerSeed.js";

/**
 * サーバーが HTML に埋めた種を、画面が最初の描画の初期値にすること（ADR-0114 の 2026-12-29 追記）。
 * 取得が間に合わなくても名前・級・公式成績が残り、取れたら差し替わる。種は作り物の値（手元には middleware が無いので、
 * 返る HTML に試験が差し込む）
 */
const SEED_NAME = "種野太郎";
const period = (year, no) => ({
  period_year: year, period_no: no, calc_from: `${year - 1}-11-01`, calc_to: `${year}-04-30`,
  grade: "B1", win_rate: 9.87, top2_rate: 33.3, starts: 90, finals: 1, wins: 0, avg_st: 0.17,
});
const material = {
  profile: { racer_id: 3941, name: "種野　　太郎", birth_date: "1980-01-01", branch: "愛知" },
  grade: "B1",
  latestRaceId: "2026-01-05-01-01",
  periodRows: [period(2026, 2), period(2027, 1)],
};

async function seeded(page, racerId = "3941", text = serializeRacerSeed(buildRacerSeed(material, racerId))) {
  const path = `/racer/${racerId}`;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().resourceType() !== "document") return route.fallback();
      // 外枠は手元の vite が返す index.html（配備と同じ形）。録画の外の手元の画面なので、試験の側から取る
      const shell = await (await fetch(route.request().url())).text();
      const body = shell
        .replace('<div id="root"></div>', () => `<div id="root">${racerRawBodyHtml(material, racerId)}</div>`)
        .replace("</body>", () => `<script type="application/json" id="${RACER_SEED_ELEMENT_ID}">${text}</script></body>`);
      expect(body, "外枠に差し込めない").toContain(RACER_SEED_ELEMENT_ID);
      return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body });
    },
  );
}

// 返さない（取得が間に合わない読み手の形）
const hang = (page, pattern) => page.route(pattern, () => new Promise(() => {}));
const hangAll = async (page) => {
  await hang(page, "**/rest/v1/**");
  await hang(page, "**/api/**");
};
const h1 = (page) => page.locator(".racer-profile-header h1");

test("取得が返らなくても名前・級・公式成績が出て、読み込み中に戻らず、noindex にしない", async ({ page }) => {
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector(".racer-profile-loading")) window.sawLoading = true;
    }).observe(document, { childList: true, subtree: true });
  });
  await hangAll(page);
  await seeded(page);
  await page.goto("/racer/3941");
  await expect(h1(page)).toHaveText(SEED_NAME);
  await expect(page.locator(".racer-profile-header-grade")).toHaveText("B1");
  await expect(page.locator(".racer-official-stats")).toContainText("9.87");
  // A1 でなくニュースも無い材料。届く前に noindex にしない
  await expect(page.locator('meta[name="robots"][content^="noindex"]')).toHaveCount(0);
  expect(await page.evaluate(() => window.sawLoading ?? false)).toBe(false);
});

test("取得できたら種の値が新しい値に替わり、古い値が残らない", async ({ page }) => {
  await seeded(page);
  await page.goto("/racer/3941");
  await expect(h1(page)).toHaveText("池田浩二");
  await expect(page.locator(".racer-profile-page")).not.toContainText(SEED_NAME);
  await expect(page.locator(".racer-official-stats")).not.toContainText("9.87");
});

test("プロフィールの取得が落ちても本文が残る", async ({ page }) => {
  await page.route("**/rest/v1/racer_profiles*", (route) => route.abort());
  await seeded(page);
  await page.goto("/racer/3941");
  await expect(page.locator("#racer-news .inline-fetch-error")).toBeVisible({ timeout: 30000 });
  await expect(h1(page)).toHaveText(SEED_NAME);
  await expect(page.locator(".racer-profile-error")).toHaveCount(0);
});

for (const [name, text] of [
  ["版違い", serializeRacerSeed({ ...buildRacerSeed(material, "3941"), seedV: 0 })],
  ["壊れた JSON", "{"],
]) {
  test(`種が${name}なら、種が無いときと同じ`, async ({ page }) => {
    await hangAll(page);
    await seeded(page, "3941", text);
    await page.goto("/racer/3941");
    await expect(page.locator(".racer-profile-loading")).toBeVisible();
  });
}

const moveTo = (page, racerId) =>
  page.evaluate((id) => {
    window.history.pushState({}, "", `/racer/${id}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, racerId);

test("別の選手へ移って取得が落ちたら前の選手は残らず、次の選手は出る", async ({ page }) => {
  await page.route(/racer_profiles\?.*racer_id=eq\.4320/, (route) => route.abort());
  await seeded(page);
  await page.goto("/racer/3941");
  await expect(h1(page)).toHaveText("池田浩二");
  await moveTo(page, "4320");
  await expect(page.locator(".racer-profile-error")).toContainText("登録番号4320", { timeout: 30000 });
  await expect(page.locator(".racer-profile-page")).not.toContainText("池田浩二");
  // 失敗の画面が次の選手に残らない
  await moveTo(page, "3941");
  await expect(h1(page)).toHaveText("池田浩二");
  await expect(page.locator(".racer-profile-error")).toHaveCount(0);
});
