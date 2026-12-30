// レース詳細のまとめ読みの束（ADR-0122）: 束ありと束なしで字が同じ・開いた時の直読みが0・束の失敗の表のとおりに動く。
// 束は、同じ録画で先に束なしで開いて出た読みから作る（旗は切のまま、端末の印で開く）
import { test, expect } from "./fixtures.js";
import { bundleKey } from "../src/pure/raceBundle.js";

const RACE = "/race/2026-09-29-16-12"; // 結果の出たレース
const OPEN_RACE = "/race/2026-12-05-12-11"; // 締切前のレース（開くと基本情報のタブ）
const REST = /\/rest\/v1\//;

const screenText = async (page) =>
  (await page.locator("body").innerText())
    .split("\n")
    .filter((line) => line !== "マイボード") // 端末の1割の抜き出しで出たり出なかったりする
    .join("\n");

async function open(page, race = RACE) {
  await page.goto(race);
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[role="tabpanel"]')).toContainText(/\d\.\d/);
  // 遅れて埋まる区画を待つ: 字が 1.5 秒変わらなくなるまで
  let last = "";
  await expect
    .poll(async () => {
      const now = await screenText(page);
      const same = now === last;
      last = now;
      return same;
    }, { intervals: [1500], timeout: 30_000 })
    .toBe(true);
  return last;
}

const supabaseReads = (page) => {
  const reads = [];
  page.on("request", (r) => {
    if (REST.test(r.url()) && r.method() !== "OPTIONS") reads.push(bundleKey(r.method(), r.url(), r.postData() ?? undefined));
  });
  return reads;
};

/** 束なしで開いて、束の中身（鍵 → [status, 本文]）と画面の字を作る */
async function recordDirect(page, race) {
  const entries = {};
  const pending = [];
  const collect = (res) => {
    const r = res.request();
    if (!REST.test(r.url()) || r.method() === "OPTIONS") return;
    pending.push(res.text().then((body) => {
      entries[bundleKey(r.method(), r.url(), r.postData() ?? undefined)] = [res.status(), body ? JSON.parse(body) : null];
    }));
  };
  page.on("response", collect);
  const text = await open(page, race);
  page.off("response", collect);
  await Promise.all(pending);
  return { entries, text };
}

/** 端末の控えを消して、束を使う印を付けて開き直す準備。reply(part) が束の応答を決める */
async function useBundle(page, reply) {
  const requested = [];
  await page.route("**/api/race-bundle*", async (route) => {
    const part = new URL(route.request().url()).searchParams.get("part");
    requested.push(part);
    const { status = 200, entries = {}, code } = reply(part);
    await route.fulfill({ status, json: { entries, code } });
  });
  await page.evaluate(() => localStorage.clear());
  await page.addInitScript(() => localStorage.setItem("boatai-user:race-bundle", "on"));
  return requested;
}

// 束の中身を2本に分ける（どちらの本に入っていても答えることを見る）
const halves = (entries) => (part) => ({
  entries: Object.fromEntries(Object.entries(entries).filter((_, i) => (i % 2 === 0) === (part === "first"))),
});

test("束ありは束なしと字が同じで、開いた時の直読みが0", async ({ page }) => {
  const whileOff = [];
  page.on("request", (r) => r.url().includes("/api/race-bundle") && whileOff.push(r.url()));
  const direct = await recordDirect(page);
  expect(Object.keys(direct.entries).length).toBeGreaterThan(20);
  expect(whileOff).toEqual([]); // 旗が切で端末の印も無ければ、束を取りにいかない
  const requested = await useBundle(page, halves(direct.entries));
  const reads = supabaseReads(page);
  const text = await open(page);
  expect(requested.sort()).toEqual(["first", "rest"]);
  expect(reads).toEqual([]);
  expect(text).toBe(direct.text);
});

for (const status of [403, 404, 500]) {
  test(`束の口が ${status} なら直に読み、次のレースでは束を取りにいかない`, async ({ page }) => {
    const direct = await recordDirect(page);
    const requested = await useBundle(page, () => ({ status }));
    const reads = supabaseReads(page);
    expect(await open(page)).toBe(direct.text);
    expect(reads.length).toBeGreaterThan(20);
    expect(requested).toHaveLength(2);
    await page.getByRole("link", { name: "11R", exact: true }).first().click();
    await expect(page).toHaveURL(/2026-09-29-16-11/);
    await page.waitForLoadState("networkidle");
    expect(requested).toHaveLength(2);
  });
}

test("口が混んでいる 503（code BUSY）は取り直さず直に読み、次のレースでは束を取る", async ({ page }) => {
  const direct = await recordDirect(page);
  const requested = await useBundle(page, () => ({ status: 503, code: "BUSY" }));
  const reads = supabaseReads(page);
  expect(await open(page)).toBe(direct.text);
  expect(reads.length).toBeGreaterThan(20);
  expect(requested).toHaveLength(2);
  await page.getByRole("link", { name: "11R", exact: true }).first().click();
  await expect(page).toHaveURL(/2026-09-29-16-11/);
  await expect.poll(() => requested.length, { timeout: 20_000 }).toBe(4);
});

test("束の口が 503 なら1回だけ取り直し、待っていた読みは直に読まず失敗を表示する", async ({ page }) => {
  await recordDirect(page, OPEN_RACE);
  const requested = await useBundle(page, () => ({ status: 503 }));
  const reads = supabaseReads(page);
  await page.goto(OPEN_RACE);
  await expect.poll(() => requested.length, { timeout: 20_000 }).toBe(4);
  const retry = page.getByRole("button", { name: "再読み込み" }).first();
  await expect(retry).toBeVisible({ timeout: 20_000 });
  // 束を待っていた読みも、直後に出た読みも、直には出ない
  expect(reads).toEqual([]);
  // 利用者の再読み込みは、今の道で読み直す
  await page.waitForTimeout(2500);
  await retry.click();
  await expect.poll(() => reads.length).toBeGreaterThan(0);
});

test("束の中の失敗した読み（上流の 5xx）は直に読み直さず、その区画だけ失敗にする", async ({ page }) => {
  const direct = await recordDirect(page);
  const broken = Object.keys(direct.entries).find((key) => key.includes("/rest/v1/race_odds_final?"));
  expect(broken).toBeTruthy();
  await useBundle(page, halves({ ...direct.entries, [broken]: [500, null] }));
  const reads = supabaseReads(page);
  const text = await open(page);
  expect(reads).toEqual([]);
  expect(text).not.toBe(direct.text);
});
