// /today の計画（runTodayPlan）が、本文の型が朝の投稿（todayBody="morning"）の日に 08:15 の時刻の組で動き、材料→型→本文→画像1枚の下書きを書き、同じ版・同じ本文なら作り直さず、画像が撮れない日は最後の回だけ本文だけで下書きにして Slack に「画像なし」と添え、自動の日は held_manual にすることを守る（docs/design/morning-post-rebuild、D72 Q3）
// store・材料・撮影・Storage・Slack は偽物。外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { TODAY_URL, runTodayPlan, todayTimesOf } from "../lib/snsTodayPlanner.js";
import { MORNING_LAST_TRY_MS } from "../lib/snsTodayPlannerMorningRun.js";

const DATE = "2026-12-22";
const at = (hhmm) => new Date(`${DATE}T${hhmm}:00+09:00`);
const NAMES = { "venues.4": "平和島", "venues.18": "徳山", "inCaution.level.high": "崩れやすい", "inCaution.level.mid": "中くらい", "inCaution.level.low": "堅め" };
const t = (key) => NAMES[key] ?? key;
// /today の画面の印は、どの画面の鍵でも同じ1つを返す
const markers = new Proxy({}, { get: () => ["m"] });
const rid = (v, r) => `${DATE}-${String(v).padStart(2, "0")}-${String(r).padStart(2, "0")}`;
const material = {
  date: DATE, sendAt: "08:15", racesTotal: 120,
  races: [
    { race_id: rid(4, 4), venue: 4, rno: 4, start: "11:05", pct: 77, level: "high", alertBoats: [5] },
    { race_id: rid(18, 2), venue: 18, rno: 2, start: "09:40", pct: 30, level: "low", alertBoats: [] },
  ],
  alerts: [{ race_id: rid(4, 4), venue: 4, rno: 4, start: "11:05", boat: 5, name: "五号 次郎", grade: "A2" }],
  rookies: [701, 702, 703].map((id, i) => ({
    racer_id: id, name: `若手${id} 花子`, grade: "B2", firstRunDate: "2026-10-01",
    races: [{ race_id: rid(18, i + 1), venue: 18, rno: i + 1, start: "10:00", boat: 6 - i }],
  })),
  yesterday: { date: "2026-12-21", complete: false, alerts: [], caution: [] },
  finals: [],
};

function world({ control = { mode: "manual" }, shoot = async () => ({ png: Buffer.alloc(64) }), ready = true } = {}) {
  const rows = { drafts: [], items: [], tracking: [], images: [], notes: [] };
  const store = {
    todayState: async () => ({ draft: rows.drafts.at(-1) ?? null, item: rows.items.at(-1) ?? null, reply: null }),
    control: async () => control,
    morningHistory: async () => [],
    insertDraft: async (row) => (rows.drafts.push({ id: rows.drafts.length + 1, ...row }), rows.drafts.at(-1)),
    updateTodayDraft: async (id, fields) => Object.assign(rows.drafts.find((d) => d.id === id), fields),
    insertItem: async (row) => (rows.items.push({ id: rows.items.length + 1, ...row }), rows.items.at(-1)),
    updateItem: async (id, _prev, fields) => Object.assign(rows.items.find((i) => i.id === id), fields),
  };
  const deps = {
    todayBody: "morning",
    store, t, riskRules: [],
    getDigest: async () => ({ day: { generated_at: `${DATE}T05:30:00+09:00`, race_count: 120 }, rows: [] }),
    loadMaterial: async () => (ready ? { ready: true, material } : { ready: false, reason: "digest_not_ready" }),
    headless: {
      inspect: async () => ({ finalUrl: TODAY_URL, visibleSelectors: ["m"] }),
      screenshotHtml: shoot,
    },
    markers,
    trackingStore: { save: async (row) => rows.tracking.push(row) },
    saveImage: async (path) => rows.images.push(path),
    signImage: async (path) => `https://img.test/${path}`,
    notify: async (text) => rows.notes.push(text),
  };
  const run = (hhmm, mode = "live") => runTodayPlan({ mode, now: () => at(hhmm) }, deps).then((r) => r.report.items[0]);
  return { rows, run };
}

test("朝の投稿の時刻の組は 07:50〜09:00・08:15 送り。型 v3 は今のまま", () => {
  assert.equal(todayTimesOf("morning").sendAt, "08:15");
  assert.equal(todayTimesOf(undefined).sendAt, "07:00");
  assert.equal(MORNING_LAST_TRY_MS, 5 * 60 * 1000);
});

test("07:50 より前は動かない。09:00 を過ぎて下書きが無ければ missed", async () => {
  const w = world();
  assert.equal((await w.run("07:45")).reason, "outside_window");
  assert.equal((await w.run("09:00")).outcome, "missed");
});

test("下書きを書く: 型・送る時刻・画像1枚・本文の短い URL（m の札）・追跡の UTM。同じ版・同じ本文の次の回は作り直さない", async () => {
  const w = world();
  const first = await w.run("07:55");
  assert.equal(first.outcome, "manual");
  assert.equal(first.content_type, "morning_1");
  const [draft] = w.rows.drafts;
  assert.equal(draft.source_data.morning.type, 1);
  assert.equal(draft.source_data.morning.send_at, "08:15");
  assert.equal(draft.source_data.morning.image_missing, null);
  assert.equal(draft.scheduled_at, at("08:15").toISOString());
  assert.deepEqual(draft.source_data.image_paths, w.rows.images);
  assert.equal(w.rows.images.length, 1);
  assert.ok(draft.caption_text.includes(`/x/today?d=${DATE}-m1`));
  assert.equal(w.rows.tracking[0].utm_content, `${DATE}-m1`);
  assert.equal(w.rows.items[0].state, "manual");
  assert.ok(!w.rows.notes[0].includes("画像なし"));
  assert.equal((await w.run("08:05")).outcome, "unchanged");
  assert.equal(w.rows.drafts.length, 1);
});

test("材料がそろわない日は送らない。shadow は書かない", async () => {
  assert.equal((await world({ ready: false }).run("08:00")).reason, "morning:digest_not_ready");
  const w = world();
  assert.equal((await w.run("08:00", "shadow")).outcome, "manual");
  assert.equal(w.rows.drafts.length, 0);
});

test("画像が撮れないうちは投げて次の回へ。最後の回（08:55〜）は本文だけで下書きにし、Slack に画像なしと添える", async () => {
  const broken = async () => { throw new Error("browser closed\nlog"); };
  const w = world({ shoot: broken });
  await assert.rejects(w.run("08:30"), /morning_image_not_ready（browser closed）/);
  assert.equal(w.rows.drafts.length, 0);
  const last = await w.run("08:55");
  assert.equal(last.outcome, "manual");
  const [draft] = w.rows.drafts;
  assert.equal(draft.source_data.image_paths, undefined);
  assert.equal(draft.cover_image_path, null);
  assert.equal(draft.source_data.morning.image_missing, "browser closed");
  assert.match(w.rows.notes[0], /画像なし: 撮れなかったので本文だけ。理由 browser closed/);
});

test("自動（mode=auto）の日に画像が撮れなければ送らず held_manual", async () => {
  const w = world({ control: { mode: "auto", auto_approver_id: "a1" }, shoot: async () => { throw new Error("oom"); } });
  const last = await w.run("08:58");
  assert.equal(last.outcome, "held_manual");
  assert.equal(w.rows.items[0].state, "held_manual");
  assert.match(w.rows.items[0].held_reason, /画像が撮れないので自動では送らない: oom/);
  assert.match(w.rows.notes[0], /画像が撮れなかったので自動では送らない/);
  assert.ok(!w.rows.notes[0].includes("禁止表現"));
});
