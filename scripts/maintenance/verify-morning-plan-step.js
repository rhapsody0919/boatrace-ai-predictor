// 毎朝の X 投稿の計画の段（snsTodayPlannerMorning.js）と型の履歴の読み（snsTodayPlannerStore.js の morningHistory）が、材料がそろわない日は送らず、残した型を作り直しで変えず、本文が同じなら作り直さず、画像が撮れない日は最後の回だけ画像なしで返すことを守る（docs/design/morning-post-rebuild、D72 Q3）
// 材料・履歴・撮影・fetch は偽物。外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MORNING_BODY,
  captureMorning,
  morningHtml,
  morningNamesOf,
  morningRecord,
  morningSame,
  morningTypeOf,
  prepareMorning,
} from "../lib/snsTodayPlannerMorning.js";
import { createTodayStore } from "../lib/snsTodayPlannerStore.js";

const V = { 2: "戸田", 9: "津", 13: "尼崎", 21: "芦屋" };
const LV = { high: "崩れやすい", mid: "中くらい", low: "堅め" };
const t = (key) => {
  const [head, tail] = key.split(/\.(?=[^.]+$)/);
  if (head === "venues") return V[tail];
  if (head === "inCaution.level") return LV[tail];
  throw new Error(`訳が無い: ${key}`);
};
const names = morningNamesOf(t);
const id = (v, r) => `2026-12-21-${String(v).padStart(2, "0")}-${String(r).padStart(2, "0")}`;
const race = (v, rno, start, pct, alertBoats = []) => ({
  race_id: id(v, rno), venue: v, rno, start, pct, level: pct >= 55 ? "high" : pct >= 35 ? "mid" : "low", alertBoats,
});
const rookie = (racer_id, firstRunDate, venue, rno, start, boat) => ({
  racer_id, name: `新人${racer_id} 太郎`, grade: "B2", firstRunDate,
  races: [{ race_id: id(venue, rno), venue, rno, start, boat }],
});
const material = (extra = {}) => ({
  date: "2026-12-21", sendAt: "08:15", racesTotal: 144,
  races: [race(13, 2, "10:41", 58), race(9, 3, "11:27", 82, [6]), race(21, 1, "08:47", 40)],
  alerts: [{ race_id: id(9, 3), venue: 9, rno: 3, start: "11:27", boat: 6, name: "外枠 一郎", grade: "A1" }],
  rookies: [rookie(5401, "2026-11-20", 9, 3, "11:27", 5), rookie(5402, "2025-12-01", 13, 5, "12:30", 6), rookie(5403, "2026-11-01", 2, 1, "09:00", 4)],
  yesterday: { date: "2026-12-20", complete: false, alerts: [], caution: [] },
  finals: [],
  ...extra,
});
const ready = (m = material()) => async () => ({ ready: true, material: m });
const env = (over = {}) => ({
  date: "2026-12-21", sendAt: "08:15", existing: {},
  loadMaterial: ready(), history: async () => [], urlOf: (type) => `https://x.test/x/today?d=2026-12-21-m${type}`,
  names, ...over,
});

test("訳から会場名と段の呼び名を引く", () => {
  assert.equal(names.venueName(13), "尼崎");
  assert.deepEqual(names.levelLabels, LV);
  assert.equal(MORNING_BODY, "morning");
});

test("材料がそろわない日は送らず、理由を残す", async () => {
  const r = await prepareMorning(env({ loadMaterial: async () => ({ ready: false, reason: "daily_not_ready" }) }));
  assert.deepEqual(r, { extra: { outcome: "skipped", reason: "morning:daily_not_ready" } });
});

test("型を選び、本文に札つきの URL が入り、検査を通る。崩れやすさの1位にアラートがあれば型1", async () => {
  const r = await prepareMorning(env());
  assert.equal(r.morning.type, 1);
  assert.ok(r.morning.post.text.includes("https://x.test/x/today?d=2026-12-21-m1"));
  assert.match(r.morning.sha, /^[0-9a-f]{64}$/);
});

test("下書きに残した型は、材料が変わっても作り直しで変えない。昨日が型1 なら履歴で別の型", async () => {
  const stored = { draft: { source_data: { morning: { type: 3 } } } };
  assert.equal((await prepareMorning(env({ existing: stored }))).morning.type, 3);
  assert.deepEqual(await morningTypeOf({ type: 2 }, material(), async () => { throw new Error("読まない"); }), { type: 2, reason: "stored" });
  const r = await prepareMorning(env({ history: async () => [{ date: "2026-12-20", type: 1 }] }));
  assert.notEqual(r.morning.type, 1);
});

test("本文が前の下書きと同じなら作り直さない（sha で比べる）", async () => {
  const { morning } = await prepareMorning(env());
  assert.equal(morningSame({ draft: { source_data: { morning: { text_sha256: morning.sha } } } }, morning), true);
  assert.equal(morningSame({ draft: { source_data: { morning: { text_sha256: "x" } } } }, morning), false);
  assert.equal(morningSame({}, morning), false);
  assert.deepEqual(morningRecord(morning, null), { type: 1, reason: morning.reason, send_at: "08:15", text_sha256: morning.sha, image_missing: null });
});

test("型ごとの画像の HTML（型1 早見表・型3 新人）", async () => {
  const one = (await prepareMorning(env())).morning;
  assert.ok(morningHtml(one, names).includes("82"));
  const three = (await prepareMorning(env({ existing: { draft: { source_data: { morning: { type: 3 } } } } }))).morning;
  assert.ok(morningHtml(three, names).includes("新人5401 太郎"));
});

test("撮れたら1枚。撮れなければ最後の回でない間は投げ、最後の回は画像なしで理由を返す。大きすぎる画像も撮れない扱い", async () => {
  const { morning } = await prepareMorning(env());
  const png = Buffer.alloc(100);
  const ok = await captureMorning(morning, { headless: { screenshotHtml: async ({ html }) => ({ png, html }) }, names, lastTry: false });
  assert.deepEqual(ok, { shots: [png], imageMissing: null });
  const broken = { screenshotHtml: async () => { throw new Error("browser has been closed\nlog"); } };
  await assert.rejects(captureMorning(morning, { headless: broken, names, lastTry: false }), /morning_image_not_ready（browser has been closed）/);
  assert.deepEqual(await captureMorning(morning, { headless: broken, names, lastTry: true, info: () => "・空き1MB" }), {
    shots: [], imageMissing: "browser has been closed・空き1MB",
  });
  const big = { screenshotHtml: async () => ({ png: Buffer.alloc(6 * 1024 * 1024) }) };
  assert.equal((await captureMorning(morning, { headless: big, names, lastTry: true })).imageMissing, "image_too_large");
});

test("型の履歴は今日より前の7日の朝の投稿の下書きから読む", async () => {
  const seen = [];
  const store = createTodayStore({
    url: "https://db.test", key: "k",
    fetchImpl: async (url) => {
      seen.push(decodeURIComponent(url));
      return { ok: true, text: async () => JSON.stringify([{ day: "2026-12-19", type: "2" }, { day: "2026-12-20", type: "1" }]) };
    },
  });
  assert.deepEqual(await store.morningHistory("2026-12-21"), [{ date: "2026-12-19", type: 2 }, { date: "2026-12-20", type: 1 }]);
  assert.match(seen[0], /source_data->digest->>date=gte\.2026-12-14&source_data->digest->>date=lt\.2026-12-21/);
  assert.match(seen[0], /source_data->morning=not\.is\.null/);
});
