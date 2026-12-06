#!/usr/bin/env node
/**
 * ヘッダの出し分け my_arm の組を、公開の後・窓の中だけ1回決めて保存し、読み込みの最初の page_view の前に付けることを照らす。
 *
 * 組が読み込みのたびに変わる・窓の後に来た端末に組を付ける・page_view の後に付けると、spec §6 の (c)（on と off の比べ）が化ける
 * （docs/design/my-dashboard/spec.md §6、measurement-planner 2026-12-06）。
 *
 *   node scripts/maintenance/verify-my-arm.js
 */
import assert from "node:assert/strict";

// 端末の保存と gtag の作り物。fail を true にすると保存に失敗する（プライベートモード）
const saved = new Map();
const gtagCalls = [];
let fail = false;
const storage = {
  getItem: (k) => saved.get(k) ?? null,
  setItem(k, v) {
    if (fail) throw new Error("quota");
    saved.set(k, `${v}`);
  },
  removeItem: (k) => void saved.delete(k),
  key: (i) => Array.from(saved.keys())[i] ?? null,
  get length() {
    return saved.size;
  },
};
Object.assign(globalThis, { localStorage: storage, window: { gtag: (...a) => gtagCalls.push(a), location: { origin: "https://example.test" } } });

const { MY_ARM_KEY, MY_ARM_OFF_RATE, parseMyArm, assignMyArm, showMyHeader } = await import("../../src/pure/myArm.js");
const { recordMyArm, trackPageView } = await import("../../src/utils/analytics.js");
const { MY_DASHBOARD_PUBLIC, MY_ARM_UNTIL } = await import("../../src/config/featureFlags.js");

const until = "2026-12-31";
const win = { today: "2026-12-10", until };

// 純関数: 割合の境、保存済みは引き直さない、窓が無い・窓の後は作らない
assert.equal(assignMyArm(null, { ...win, rand: MY_ARM_OFF_RATE - 1e-9 }).arm, "off");
assert.equal(assignMyArm(null, { ...win, rand: MY_ARM_OFF_RATE }).arm, "on");
const off = assignMyArm(null, { ...win, rand: 0 }).save;
assert.deepEqual(assignMyArm(off, { ...win, rand: 0.99 }), { arm: "off", save: null }, "保存済みの組は引き直さない");
assert.deepEqual(assignMyArm(null, { today: "2027-01-01", until, rand: 0 }), { arm: null, save: null }, "窓の後に来た端末は組を作らない");
assert.deepEqual(assignMyArm(null, { today: "2026-12-10", until: null, rand: 0 }), { arm: null, save: null }, "窓が無ければ作らない");
assert.equal(parseMyArm("{"), null);
assert.equal(parseMyArm(JSON.stringify({ v: 1, arm: "x" })), null);

// ヘッダ: off は窓の中だけ出さない、窓の後・on・組なしは出す
assert.equal(showMyHeader("off", { today: until, until }), false);
assert.equal(showMyHeader("off", { today: "2027-01-01", until }), true);
assert.equal(showMyHeader("on", win), true);
assert.equal(showMyHeader(null, win), true);

// 公開の前（今の定数）は組を作らない
assert.equal(MY_DASHBOARD_PUBLIC, false);
assert.equal(MY_ARM_UNTIL, null);
recordMyArm(new Date("2026-12-10T03:00:00Z"));
assert.equal(saved.has(MY_ARM_KEY), false, "公開の前は組を作らない");
recordMyArm(new Date("2026-12-10T03:00:00Z"), { isPublic: false, until, rand: 0 });
assert.equal(saved.has(MY_ARM_KEY), false, "終わりの日が入っていても、公開の前は組を作らない");

// 保存できない端末は組を持たない
fail = true;
recordMyArm(new Date("2026-12-10T03:00:00Z"), { isPublic: true, until, rand: 0 });
assert.equal(saved.has(MY_ARM_KEY), false);
fail = false;

// 公開の後・窓の中: 1回決めて保存し、最初の page_view の前に1回だけ付ける
recordMyArm(new Date("2026-12-10T03:00:00Z"), { isPublic: true, until, rand: 0 });
recordMyArm(new Date("2026-12-11T03:00:00Z"), { isPublic: true, until, rand: 0.99 });
assert.equal(parseMyArm(saved.get(MY_ARM_KEY)), "off", "次の読み込みでも組は変わらない");
trackPageView("/");
const armAt = gtagCalls.findIndex((c) => c[0] === "set" && c[2]?.my_arm);
const viewAt = gtagCalls.findIndex((c) => c[0] === "event" && c[1] === "page_view");
assert.ok(armAt >= 0 && armAt < viewAt, "最初の page_view より前に my_arm を付ける");
assert.equal(gtagCalls[armAt][2].my_arm, "off");
gtagCalls.length = 0;
trackPageView("/racers");
assert.equal(gtagCalls.some((c) => c[2]?.my_arm), false, "2回目のページ表示では付け直さない");

console.log("verify-my-arm: OK");
