// 毎朝の /today の X 投稿の材料の読み取り（scripts/lib/snsMorningMaterial.js）が、材料のそろいを見てから MorningMaterial を組む（docs/design/morning-post-rebuild/plan.md §2）
// 朝の一覧・今日のアラート・昨日の要約（race_date=昨日、今朝の generated_at）がそろわなければ ready:false。中止のレース・欠場の艇を外す。昨日の結果の未そろいを complete:false に。
// 返還のレースは数えない。優勝戦は SG・G1 の節だけ6艇の見込みと今節の着を読み、今節の走は節の開始日〜昨日だけ読む。外部接続なし（偽の PostgREST）
import assert from "node:assert/strict";
import { loadMorningMaterial } from "../lib/snsMorningMaterial.js";

const D = "2026-12-21";
const Y = "2026-12-20";
const ic = (races) => ({ inCaution: { racesTotal: 144, races } });
const icRace = (race_id, venue_code, race_number, start_time, pct, level) => ({ race_id, venue_code, race_number, start_time, pct, level });
const entry = (race_id, boat_number, racer_id, player_name, extra = {}) => ({ race_id, boat_number, racer_id, player_name, grade: "A1", is_absent: false, ...extra });

const tables = () => ({
  morning_digest_days: [
    { digest_date: D, generated_at: "2026-12-20T20:30:00Z", notes: ic([icRace(`${D}-09-03`, 9, 3, "11:27:00", 82, "high"), icRace(`${D}-02-01`, 2, 1, "10:00:00", 70, "high"), icRace(`${D}-13-12`, 13, 12, "16:03:00", 27, "low")]) },
    { digest_date: Y, generated_at: "2026-12-19T20:30:00Z", notes: ic([icRace(`${Y}-02-04`, 2, 4, "12:00:00", 58, "high"), icRace(`${Y}-02-06`, 2, 6, "13:00:00", 58, "high"), icRace(`${Y}-02-07`, 2, 7, "13:30:00", 40, "mid")]) },
  ],
  outer_alert_predictions: [
    { race_date: D, race_id: `${D}-09-03`, p_win: [0.3, 0.1, 0.1, 0.1, 0.3, 0.1], alert5_band: 1, alert6_band: null },
    { race_date: D, race_id: `${D}-02-01`, p_win: [0.3, 0.1, 0.1, 0.1, 0.3, 0.1], alert5_band: null, alert6_band: 2 },
    { race_date: D, race_id: `${D}-13-12`, p_win: [0.8, 0.06, 0.05, 0.04, 0.04, 0.01], alert5_band: null, alert6_band: null },
  ],
  outer_alert_daily: [{ race_date: Y, generated_at: "2026-12-20T22:43:00Z", alerts: [{ race_id: `${Y}-02-04`, boat: 6, pos: 2, excluded: false }, { race_id: `${Y}-02-06`, boat: 5, pos: null, excluded: true }] }],
  races: [
    { race_date: D, race_id: `${D}-09-03`, venue_code: 9, race_number: 3, start_time: "11:27:00", cancellation_status: null },
    { race_date: D, race_id: `${D}-02-01`, venue_code: 2, race_number: 1, start_time: "10:00:00", cancellation_status: "confirmed" },
    { race_date: D, race_id: `${D}-13-01`, venue_code: 13, race_number: 1, start_time: "10:41:00", cancellation_status: null },
    { race_date: D, race_id: `${D}-13-12`, venue_code: 13, race_number: 12, start_time: "16:03:00", cancellation_status: null },
    { race_date: Y, race_id: `${Y}-02-04`, venue_code: 2, race_number: 4, cancellation_status: null },
    { race_date: Y, race_id: `${Y}-02-06`, venue_code: 2, race_number: 6, cancellation_status: null },
  ],
  rookie_daily: [{ race_date: D, racer_id: 5503, first_run_date: "2026-11-15", race_ids: [`${D}-13-01`] }, { race_date: D, racer_id: 5509, first_run_date: "2026-11-15", race_ids: [`${D}-02-01`] }],
  race_conditions: [{ race_id: `${D}-13-12`, race_stage: "優勝戦" }],
  race_series: [{ venue_code: 13, start_date: "2026-12-16", end_date: D, title: "大きな節", kind: "g1" }],
  race_entries: [
    entry(`${D}-09-03`, 5, 4001, "川原　祐明"), entry(`${D}-02-01`, 6, 4002, "中止 艇"), entry(`${D}-13-01`, 6, 5503, "中井　 海仁", { grade: "B2" }),
    entry(`${D}-02-01`, 4, 5509, "中止 新人", { grade: "B2" }),
    ...[1, 2, 3, 4, 5, 6].map((b) => entry(`${D}-13-12`, b, 3000 + b, `優勝 ${b}`)),
    entry("2026-12-15-13-05", 1, 3001, "優勝 1"), entry("2026-12-16-13-05", 3, 3001, "優勝 1"), entry("2026-12-17-05-05", 2, 3001, "優勝 1"),
    entry(`${Y}-02-04`, 6, 4100, "井口 佳典"), entry(`${Y}-02-06`, 5, 4101, "返還 艇"),
  ],
  race_results: [
    { race_id: `${Y}-02-04`, rank1: 2, rank2: 6, rank3: 3, rank4: 1, rank5: 4, rank6: 5, refund_boats: [] },
    { race_id: "2026-12-16-13-05", rank1: 3, rank2: 1, rank3: 2, rank4: 4, rank5: 5, rank6: 6, refund_boats: [] },
  ],
});

/** 偽の PostgREST: 表の名と eq・in・like・gte・lt・lte だけを解く。読んだ path を残す */
function fakeDb(data) {
  const seen = [];
  const db = async (path) => {
    seen.push(path);
    const [table, query] = path.split("?");
    const params = new URLSearchParams(query);
    if (Number(params.get("offset") ?? 0) > 0) return [];
    let rows = data[table] ?? [];
    for (const [k, raw] of params) {
      if (["select", "order", "limit", "offset"].includes(k)) continue;
      const [op, ...rest] = raw.split(".");
      const v = rest.join(".");
      const col = (r) => (k === "race_date" && r.race_date === undefined ? r.race_id?.slice(0, 10) : r[k]);
      const test = {
        eq: (r) => String(col(r)) === v, lt: (r) => String(col(r)) < v, gte: (r) => String(col(r)) >= v, lte: (r) => String(col(r)) <= v,
        like: (r) => String(col(r)).startsWith(v.replace("*", "")),
        in: (r) => v.slice(1, -1).split(",").includes(String(col(r))),
      }[op];
      rows = rows.filter(test);
    }
    return rows;
  };
  return { db, seen };
}

const { db, seen } = fakeDb(tables());
const got = await loadMorningMaterial(db, { date: D, sendAt: "08:15" });
assert.equal(got.ready, true);
const m = got.material;
assert.equal(m.racesTotal, 144);
assert.deepEqual(m.races.map((r) => r.race_id), [`${D}-09-03`, `${D}-13-12`], "中止のレースを外す");
assert.deepEqual(m.races[0], { race_id: `${D}-09-03`, venue: 9, rno: 3, start: "11:27", pct: 82, level: "high", alertBoats: [5] });
assert.deepEqual(m.alerts, [{ race_id: `${D}-09-03`, venue: 9, rno: 3, start: "11:27", boat: 5, name: "川原 祐明", grade: "A1" }], "中止のレースのアラートを外し、名の空白を1つに");
assert.deepEqual(m.rookies.map((r) => [r.name, r.races.map((x) => x.race_id)]), [["中井 海仁", [`${D}-13-01`]]], "中止のレースしか無い新人は外す");
assert.equal(m.yesterday.complete, false, "崩れやすいと出た 02-06 に結果が無い");
assert.deepEqual(m.yesterday.caution.find((r) => r.race_id === `${Y}-02-04`), { race_id: `${Y}-02-04`, venue: 2, rno: 4, pct: 58, boat1Rank: 4, counted: true });
assert.equal(m.yesterday.caution.length, 2, "mid は入れない");
assert.deepEqual(m.yesterday.alerts.map((a) => [a.name, a.rank, a.excluded]), [["井口 佳典", 2, false], ["返還 艇", null, true]]);
const fin = m.finals[0];
assert.equal(fin.kind, "g1");
assert.equal(fin.boats.length, 6);
assert.equal(fin.boats[0].pWin, 0.8);
assert.deepEqual(fin.boats[0].meet, [1], "今節（12/16〜昨日）の尼崎の走だけ。12/15 と別の場は入れない");
assert.ok(seen.some((p) => p.startsWith("race_entries?racer_id=in.") && p.includes("race_id=gte.2026-12-16") && p.includes(`race_id=lt.${D}`)), "今節の走は範囲を付けて読む");

// 一般戦の優勝戦は6艇を読まない
const ippan = tables();
ippan.race_series[0].kind = "ippan";
const g2 = await loadMorningMaterial(fakeDb(ippan).db, { date: D, sendAt: "08:15" });
assert.deepEqual(g2.material.finals[0].boats, []);

// そろわない材料
const without = (fn) => {
  const t = tables();
  fn(t);
  return loadMorningMaterial(fakeDb(t).db, { date: D, sendAt: "08:15" });
};
assert.deepEqual(await without((t) => (t.morning_digest_days[0].generated_at = null)), { ready: false, reason: "digest_not_ready" });
assert.deepEqual(await without((t) => (t.outer_alert_predictions = [])), { ready: false, reason: "alerts_not_ready" });
assert.deepEqual(await without((t) => (t.outer_alert_daily[0].generated_at = "2026-12-19T22:43:00Z")), { ready: false, reason: "daily_not_ready" }, "昨日の朝に書いた要約は今朝の物でない");
assert.deepEqual(await without((t) => (t.outer_alert_daily = [])), { ready: false, reason: "daily_not_ready" });
// 昨日の一覧が無い日は yesterday=null
assert.equal((await without((t) => t.morning_digest_days.pop())).material.yesterday, null);

console.log("verify-morning-post-material: OK");
