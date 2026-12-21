// 毎朝の /today の X 投稿の型の選び方と材料の部品（scripts/lib/pure/morningPostType.js・morningMaterial.js）が spec の表どおりに選ぶ（docs/design/morning-post-rebuild）
// 型4（SG・G1・G2・G3 の優勝戦、一般は外す、複数の決め方）・型1（1位にアラート、昨日が型1 なら外す）・型2/3 の交互（7日を遡る）・結果の未そろいで型2 を外す・受け皿で0本にしない
// アラートの3件（締切が送る時刻より後で早い順、名指しを先頭）・新人の並び（デビューが新しい順、同じ月数は締切が早い順）。外部接続なし
import assert from "node:assert/strict";
import { alertsShown, highCount, monthsSince, rookiesShown, topCaution } from "../lib/pure/morningMaterial.js";
import { bigFinal, chooseMorningType, daysBefore } from "../lib/pure/morningPostType.js";

const race = (id, start, pct, level = pct >= 55 ? "high" : "mid", alertBoats = []) => ({
  race_id: `2026-12-21-${id}`, venue: Number(id.slice(0, 2)), rno: Number(id.slice(3)), start, pct, level, alertBoats,
});
const alert = (id, start, boat, name = `選手 ${id}`) => ({
  race_id: `2026-12-21-${id}`, venue: Number(id.slice(0, 2)), rno: Number(id.slice(3)), start, boat, name, grade: "A1",
});
const rookie = (racer_id, firstRunDate, ...starts) => ({
  racer_id, name: `新人 ${racer_id}`, grade: "B2", firstRunDate,
  races: starts.map((start, i) => ({ race_id: `2026-12-21-13-0${i + 1}`, venue: 13, rno: i + 1, start, boat: 6 })),
});
const yesterdayOk = { date: "2026-12-20", complete: true, alerts: [{ race_id: "x", venue: 2, rno: 4, boat: 6, name: "a b", grade: "A1", rank: 2, excluded: false }], caution: [] };

// 12/21 の形: 津3R 82% に 5号艇のアラート。芦屋3R は 08:15 より前の締切（芦屋1R 08:47 は後）
const base = () => ({
  date: "2026-12-21", sendAt: "08:15", racesTotal: 144,
  races: [race("09-03", "11:27", 82, "high", [5]), race("21-01", "08:10", 90), race("21-02", "09:13", 65), race("13-01", "10:41", 58), race("12-04", "12:13", 82)],
  alerts: [alert("09-03", "11:27", 5), alert("21-03", "09:39", 5), alert("24-04", "09:53", 5), alert("24-06", "10:52", 6), alert("21-00", "08:05", 6)],
  rookies: [rookie(5401, "2026-11-20", "10:41"), rookie(5402, "2026-11-01", "12:17"), rookie(5403, "2026-11-20", "15:17"), rookie(5404, "2025-12-01", "09:00")],
  yesterday: yesterdayOk, finals: [],
});

// 材料の部品
const m = base();
assert.equal(topCaution(m).race_id, "2026-12-21-09-03", "同じ 82% は締切が早い津3R。08:10 の 90% は送る前なので外す");
assert.equal(highCount(m.races), 5, "送る前の締切も含めて全部（画像の早見表の数）");
assert.deepEqual(alertsShown(m).map((a) => a.start), ["09:39", "09:53", "10:52"], "送る時刻より後で早い順の3件");
assert.deepEqual(alertsShown(m, { leadRaceId: "2026-12-21-09-03" }).map((a) => a.start), ["11:27", "09:39", "09:53"], "型1 は名指しを先頭");
assert.equal(monthsSince("2026-11-20", "2026-12-21"), 1);
assert.equal(monthsSince("2026-11-22", "2026-12-21"), 0, "日が足りなければ1引く");
assert.deepEqual(rookiesShown(m).map((r) => r.racer_id), [5401, 5402, 5403], "同じ1か月は締切が早い順（10:41・12:17・15:17）、1年の人は後");
assert.equal(rookiesShown({ ...m, rookies: [rookie(1, "2026-12-01", "08:00")] }).length, 0, "送る時刻の後のレースが無い新人は載せない");
assert.equal(daysBefore("2026-03-01", 1), "2026-02-28");

// 型4: SG・G1 の優勝戦だけ。複数は SG＞G1、同格は締切が遅い方。送る前の締切・一般戦は外す
const fin = (id, kind, start) => ({ race_id: id, venue: 1, rno: 12, start, kind, title: "t", boats: [] });
assert.equal(chooseMorningType({ ...base(), finals: [fin("a", "ippan", "16:03")] }).type, 1, "一般戦の優勝戦は型4 にしない");
for (const kind of ["sg", "g1", "g2", "g3"]) assert.equal(chooseMorningType({ ...base(), finals: [fin("a", kind, "16:03")] }).type, 4, kind);
for (const kind of ["lady", "rookie", "masters"]) assert.equal(chooseMorningType({ ...base(), finals: [fin("a", kind, "16:03")] }).type, 1, kind);
assert.equal(bigFinal({ ...base(), finals: [fin("a", "g3", "16:30"), fin("b", "g2", "15:00")] }).race_id, "b", "G2＞G3");
assert.equal(bigFinal({ ...base(), finals: [fin("a", "g1", "16:30"), fin("b", "sg", "15:00"), fin("c", "sg", "16:00")] }).race_id, "c");
assert.equal(bigFinal({ ...base(), finals: [fin("a", "g1", "16:30"), fin("b", "g1", "16:45")] }).race_id, "b");
assert.equal(bigFinal({ ...base(), finals: [fin("a", "sg", "08:00")] }), null);

// 型1: 1位にアラートがある日。昨日が型1 なら型2・型3 へ
assert.deepEqual(chooseMorningType(base()), { type: 1, reason: "top_has_alert" });
const y1 = [{ date: "2026-12-20", type: 1 }];
assert.equal(chooseMorningType(base(), y1).type, 2, "昨日が型1 で、前回の2/3 が無ければ型2");

// 1位にアラートが無い日: 直近7日の最後の2/3 の逆
const noTop = () => ({ ...base(), races: [race("09-03", "11:27", 82, "high", [])] });
assert.equal(chooseMorningType(noTop(), [{ date: "2026-12-19", type: 2 }, { date: "2026-12-20", type: 4 }]).type, 3);
assert.equal(chooseMorningType(noTop(), [{ date: "2026-12-18", type: 3 }, { date: "2026-12-20", type: 1 }]).type, 2);
assert.equal(chooseMorningType(noTop(), [{ date: "2026-12-13", type: 2 }]).type, 2, "8日前の型2 は遡らない（前回なしは型2 から）");
assert.equal(chooseMorningType(noTop(), [{ date: "2026-12-20", type: 2 }]).type, 3, "昨日と同じ型2 は選ばない");

// 型2 は結果の未そろい・昨日のアラート0件・昨日の材料なしで外す
for (const yesterday of [{ ...yesterdayOk, complete: false }, { ...yesterdayOk, alerts: [] }, null])
  assert.equal(chooseMorningType({ ...noTop(), yesterday }, [{ date: "2026-12-19", type: 3 }]).type, 3);
// 型3 は新人が3人未満で外す
assert.equal(chooseMorningType({ ...noTop(), rookies: base().rookies.slice(0, 2) }, [{ date: "2026-12-19", type: 2 }]).type, 2);

// 受け皿: 昨日と同じ型でも出す。新人1人→型3、結果だけ→型2、1位だけ→型1（アラートなし）、何も無い→null
const lone = { ...noTop(), rookies: base().rookies.slice(0, 1), yesterday: null };
assert.deepEqual(chooseMorningType(lone, [{ date: "2026-12-20", type: 3 }]), { type: 3, reason: "fallback_rookies" });
assert.deepEqual(chooseMorningType({ ...noTop(), rookies: [] }, [{ date: "2026-12-20", type: 2 }]), { type: 2, reason: "fallback_answer" });
assert.deepEqual(chooseMorningType({ ...noTop(), rookies: [], yesterday: null }), { type: 1, reason: "fallback_top" });
assert.deepEqual(chooseMorningType({ ...noTop(), races: [], rookies: [], yesterday: null }), { type: null, reason: "no_material" });

console.log("verify-morning-post-type: OK");
