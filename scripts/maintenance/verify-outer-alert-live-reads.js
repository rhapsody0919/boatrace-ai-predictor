// 締切前の再予想の読み手が、窓の中で未書き込みのレースが無ければ races（と書いた印）より先を読まず、材料は展示のそろったレースと前のレースの分だけを読んで書く行が変わらず、朝の予想を日付ごとに持ち（無い行・作り直された行は読み直し、日付が変わると読み直す）こと
import assert from "node:assert/strict";
import { compileModel } from "../../src/pure/lgbmTreeEval.js";
import { MORNING_COLS } from "../../src/pure/outerAlertLiveFeatures.js";
import { createOuterAlertLiveRun, supabaseIo } from "../lib/outerAlertLive.js";

const leaf = (v, i) => ({ leaf_index: i, leaf_value: v, leaf_count: 10 });
const tree = (a, b) => compileModel({
  objective: "binary sigmoid:1", max_feature_idx: 70, feature_names: [],
  tree_info: [{ tree_structure: { split_feature: 0, threshold: 2.5, decision_type: "<=", default_left: true, missing_type: "None", internal_count: 20, left_child: leaf(a, 0), right_child: leaf(b, 1) } }],
});
const models = { version: "live1", win: tree(1, -1), s2: [tree(0.5, -0.5)], s3: [tree(0.2, -0.2)] };

const D = "2026-12-20";
const id = (rn, d = D) => `${d}-01-${String(rn).padStart(2, "0")}`;
const x = Array.from({ length: 6 }, (_, b) => MORNING_COLS.map((_c, i) => (i === 0 ? b + 1 : 0.1 * i)));
const six = (raceId, f) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: raceId, boat_number: b, ...f(b) }));
/** 1R は発走済み、2R は展示がそろい、3R は展示前 */
const tables = (d = D) => ({
  races: ["09:00", "10:20", "10:50"].map((t, i) => ({ race_id: id(i + 1, d), race_date: d, start_time: `${t}:00` })),
  outer_alert_live: [],
  exhibition_data: [...six(id(1, d), () => ({ exhibition_time: 6.7 })), ...six(id(2, d), (b) => ({ exhibition_time: 6.7 + b / 100 }))],
  race_entries: [1, 2, 3].flatMap((rn) => six(id(rn, d), (b) => ({ racer_id: 10 + b }))),
  race_conditions: [{ race_id: id(1, d), wind_speed: 3, wave_height: 2, wind_direction: "東", weather_observed_at: `${d}T09:11:00+09:00` }],
  outer_alert_predictions: [1, 2, 3].map((rn) => ({ race_id: id(rn, d), racer_ids: [11, 12, 13, 14, 15, 16], x_morning: { cols: MORNING_COLS, rows: x }, model_version: "c1", p_top3_rookie: Array(6).fill(null), generated_at: `${d}T07:40:00+09:00` })),
});

/** 読み（表と race_id の絞り）と書いた行を記録する偽のクライアント */
function fake(db) {
  const log = { reads: [], inserted: [] };
  const client = {
    from: (table) => {
      const filters = [];
      let ids = null;
      let columns = "";
      const q = {
        select: (c) => ((columns = c), q),
        order: () => q,
        range: () => q,
        eq: (col, v) => (filters.push((r) => (r[col] ?? r.race_id.slice(0, 10)) === v), q),
        in: (col, v) => ((ids = [...v]), filters.push((r) => v.includes(r[col])), q),
        upsert: (rows) => (log.inserted.push(...rows), { select: async () => ({ data: rows, error: null }) }),
        then: (ok, ng) => {
          log.reads.push({ table, ids, columns });
          return Promise.resolve({ data: db[table].filter((r) => filters.every((f) => f(r))), error: null }).then(ok, ng);
        },
      };
      return q;
    },
  };
  return { log, client };
}

function setup(db) {
  const { log, client } = fake(db);
  const io = { ...supabaseIo(client), loadModels: async () => models };
  const run = createOuterAlertLiveRun(() => io);
  return async (hhmm, mode = "live", d = D) => {
    log.reads.length = 0;
    log.inserted.length = 0;
    const out = await run({ mode, now: () => new Date(`${d}T${hhmm}:00+09:00`) });
    return { out, tables: log.reads.map((r) => r.table), reads: log.reads, inserted: [...log.inserted] };
  };
}

// 窓の中のレースが無い（最後の締切の2分前以降）: races だけ
let tick = setup(tables());
assert.deepEqual((await tick("10:48")).tables, ["races"]);

// 窓の中が書き込み済みだけ: races と書いた印だけ
const done = tables();
done.outer_alert_live = [2, 3].map((rn) => ({ race_id: id(rn), race_date: D }));
assert.deepEqual((await setup(done)("09:55")).tables, ["races", "outer_alert_live"]);

// 展示がそろったレースが無い: 展示まで
const early = tables();
early.exhibition_data = [];
let r = await setup(early)("09:55");
assert.deepEqual(r.tables, ["races", "outer_alert_live", "exhibition_data"]);
assert.deepEqual(r.out.report.reasons, { exhibition: 2 });

// 候補は 2R だけ。材料は 2R と前の 1R の分で、書く行は1日分を丸ごと渡したときと同じ
const db = tables();
r = await setup(db)("09:55");
const idsOf = (t) => r.reads.find((q) => q.table === t).ids;
assert.deepEqual(idsOf("exhibition_data"), [id(2), id(3)]);
assert.deepEqual(idsOf("outer_alert_predictions"), [id(2)]);
assert.deepEqual(idsOf("race_entries"), [id(2)]);
assert.deepEqual(idsOf("race_conditions"), [id(2), id(1)]);
assert.equal(r.inserted.length, 1);
assert.equal(r.inserted[0].wx_src, "prev_result");
/** 同じ材料を1日分丸ごと渡したときに書く行 */
async function wholeRows(t, hhmm) {
  const day = { morning: t.outer_alert_predictions, written: [], races: t.races, exh: t.exhibition_data, entries: t.race_entries, conds: t.race_conditions };
  const inserted = [];
  await createOuterAlertLiveRun(() => ({ loadDay: async () => day, loadModels: async () => models, insert: async (row) => (inserted.push(row), 1) }))({
    mode: "live", now: () => new Date(`${D}T${hhmm}:00+09:00`),
  });
  return inserted;
}
assert.deepEqual(r.inserted, await wholeRows(db, "09:55"));

// 欠場・x_morning が null・気象の待ち・締切4分前の欠けでも、書く行は丸ごと渡したときと同じ
for (const [change, hhmm, count] of [
  [(t) => t.exhibition_data.forEach((e) => (e.is_absent = e.race_id === id(2) && e.boat_number === 1)), "09:55", 0],
  [(t) => (t.outer_alert_predictions[1].x_morning = null), "09:55", 0],
  [(t) => (t.race_conditions = []), "10:15", 0],
  [(t) => (t.race_conditions = []), "10:17", 1],
]) {
  const t = tables();
  change(t);
  const got = (await setup(t)(hhmm)).inserted;
  assert.equal(got.length, count);
  assert.deepEqual(got, await wholeRows(t, hhmm));
}

// 朝の予想: 2回目は読み直さない。日付が変わると読み直す
const two = tables();
const next = tables("2026-12-21");
for (const k of Object.keys(two)) two[k] = [...two[k], ...next[k]];
tick = setup(two);
const readMorning = (res) => res.reads.some((q) => q.columns.includes("x_morning"));
assert.ok(readMorning(await tick("09:55", "shadow")));
r = await tick("09:57", "shadow");
assert.ok(!readMorning(r));
assert.equal(r.out.report.computed, 1);
assert.ok(readMorning(await tick("09:55", "shadow", "2026-12-21")));

// 朝の生成が遅れて行が無い間は持たず、次の回に読み直して書く
const late = tables();
const morning = late.outer_alert_predictions;
late.outer_alert_predictions = [];
tick = setup(late);
assert.equal((await tick("09:55")).inserted.length, 0);
late.outer_alert_predictions = morning;
assert.equal((await tick("09:57")).inserted.length, 1);

// 朝の表を作り直した（generated_at が変わる）ら、新しい x_morning で書く
const rebuilt = tables();
tick = setup(rebuilt);
const before = (await tick("09:55")).inserted;
rebuilt.outer_alert_predictions = rebuilt.outer_alert_predictions.map((p) => ({
  ...p, generated_at: `${D}T09:56:00+09:00`, x_morning: { cols: MORNING_COLS, rows: x.map((row) => [7 - row[0], ...row.slice(1)]) },
}));
const after = (await tick("09:57")).inserted;
assert.notDeepEqual(after[0].p_win, before[0].p_win);
assert.deepEqual(after, await wholeRows(rebuilt, "09:57"));

console.log("verify-outer-alert-live-reads: OK");
