// /today の X 投稿の時刻の組（snsTodayPlannerParts.js の TODAY_TIMES_*）: 朝の投稿の組は 07:50 計画・08:15 送り・09:00 最後・09:30 失効・10:00 締切で 153 の CHECK を満たし、既定（v3）は 07:00 のまま（docs/design/morning-post-rebuild/plan.md §3）
// todaySchedule・isTodayRebuild・missedTodayText に組を渡すと、その組の時刻で決まる。引数を渡さない呼び方は今までと同じ値。外部接続なし
import assert from "node:assert/strict";
import {
  TODAY_TIMES_MORNING,
  TODAY_TIMES_V3,
  isTodayRebuild,
  todaySchedule,
} from "../lib/snsTodayPlannerParts.js";
import { missedTodayText } from "../lib/snsTodayPlannerStore.js";

const D = "2026-12-23";
const iso = (hm) => new Date(`${D}T${hm}:00+09:00`).toISOString();
const check = (w) => {
  assert.ok(w.notify_by < w.veto_until && w.veto_until < w.deadline_at, "153 の CHECK: notify_by < veto_until < deadline_at");
  assert.equal(Date.parse(w.deadline_at) - Date.parse(w.expires_at), 30 * 60e3, "失効は締切の30分前（expiry_minutes=30）");
  assert.ok(w.latest <= w.expires_at, "作れる最後は失効より前");
};

// 既定（v3）は今までと同じ
assert.deepEqual(todaySchedule(D), todaySchedule(D, null, TODAY_TIMES_V3));
assert.equal(todaySchedule(D).scheduled_at, iso("07:00"));
assert.equal(todaySchedule(D).plan_from, iso("06:30"));
check(todaySchedule(D));

// 朝の投稿の組
const w = todaySchedule(D, null, TODAY_TIMES_MORNING);
assert.deepEqual(w, {
  plan_from: iso("07:50"), latest: iso("09:00"), scheduled_at: iso("08:15"), deadline_at: iso("10:00"),
  notify_by: iso("07:50"), veto_until: iso("08:15"), expires_at: iso("09:30"),
});
check(w);
// 作れた時刻が送る時刻より後なら、その時刻に送る（作れる最後の 09:00 でも CHECK を満たす）
const late = todaySchedule(D, new Date(iso("09:00")), TODAY_TIMES_MORNING);
assert.equal(late.scheduled_at, iso("09:00"));
check(late);
assert.equal(todaySchedule(D, new Date(iso("08:00")), TODAY_TIMES_MORNING).scheduled_at, iso("08:15"), "早く作れても 08:15 まで待つ");

// 確認用の作り直しは、組の「作れる最後」を過ぎてから効く
assert.equal(isTodayRebuild(D, new Date(iso("08:30"))), true, "v3 は 08:00 を過ぎれば効く");
assert.equal(isTodayRebuild(D, new Date(iso("08:30")), TODAY_TIMES_MORNING), false, "朝の投稿は 09:00 まで効かない");
assert.equal(isTodayRebuild(D, new Date(iso("09:00")), TODAY_TIMES_MORNING), true);

// 作れなかった知らせの時刻
assert.match(missedTodayText({ date: D, events: [] }), /08:00 までに/);
assert.match(missedTodayText({ date: D, events: [] }, TODAY_TIMES_MORNING.latest), /09:00 までに/);

console.log("verify-morning-post-schedule: OK");
