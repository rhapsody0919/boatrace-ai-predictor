// 毎朝の投稿の日（cursor.today_body="morning"）は、/today の「下書きを作れなかった」の知らせが 09:00 を言い、確認用の作り直しの判定も 09:00 を境にすることを守る（型 v3 の 08:00 のままにしない。docs/design/morning-post-rebuild）
// 純粋な関数だけ。外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { finishTodayLog, isTodayRebuild, todayTimesOf } from "../lib/snsTodayPlanner.js";

const DATE = "2026-12-23";
const at = (hhmm) => new Date(`${DATE}T${hhmm}:00+09:00`);
const missed = { kind: "digest", date: DATE, outcome: "missed", reason: "no_draft_by_send_time" };

test("朝の投稿の日の「作れなかった」は 09:00 を言う。型 v3 は 08:00 のまま", () => {
  const morning = finishTodayLog(null, missed, at("09:00"), { latest: todayTimesOf("morning").latest });
  assert.match(morning.notice, /09:00 までに下書きを作れなかった/);
  const v3 = finishTodayLog(null, missed, at("08:00"));
  assert.match(v3.notice, /08:00 までに下書きを作れなかった/);
});

test("確認用の作り直しは、朝の投稿の日は 09:00 から", () => {
  const times = todayTimesOf("morning");
  assert.equal(isTodayRebuild(DATE, at("08:30"), times), false);
  assert.equal(isTodayRebuild(DATE, at("09:00"), times), true);
  assert.equal(isTodayRebuild(DATE, at("08:30")), true);
});
