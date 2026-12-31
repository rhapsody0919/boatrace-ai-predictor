// 朝の AI 予想の書き手が、本人のコース別の成績 own_morning を丸めずに残し、列が無い DB ではその列だけを除いて書き、形が違う時は null にして朝の行は書く
// 外部接続なし
import assert from "node:assert/strict";
import { OWN_COLUMN, X_COLUMN, ownMorningOf, planWrites, writeRows } from "../daily/generate-outer-alert.js";
import { mergeHistory } from "../ml/outer_alert/export.js";

const own = {
  cols: ["p_n", "p_win", "p_top3", "p_dev"], rows: Array.from({ length: 6 }, (_, i) => [61 + i, 0.3012345678901234, 0.6012345678901234, -0.001234567890123]),
  facts: { cols: ["course", "n", "win", "top3"], rows: Array.from({ length: 6 }, (_, i) => [i + 1, 61, 18, 37]), from: "2024-12-01", to: "2026-12-29" },
};
const race = (n, extra) => ({
  race_id: `2026-12-30-01-0${n}`, racer_ids: [1, 2, 3, 4, 5, 6], p_win: Array(6).fill(1 / 6), p_top2: Array(6).fill(1 / 3), p_top3: Array(6).fill(0.5),
  p_top3_rookie: Array(6).fill(null), is_female_race: false, alert5_band: null, alert6_band: null, p_trifecta: Array(120).fill(1 / 120), cond_top: null, x: Array(6).fill([1]), ...extra,
});
const planOf = (races) => planWrites({
  predictions: { race_date: "2026-12-30", model_version: "v", m2_cols: ["a"], races }, raceInputs: new Map(races.map((r) => [r.race_id, { boats: [] }])),
  startTimes: new Map(races.map((r) => [r.race_id, "23:00"])), nowMs: Date.parse("2026-12-30T00:00:00+09:00"),
});

assert.deepEqual(JSON.parse(JSON.stringify(ownMorningOf(own))), own, "値を丸めない");
const bads = [{ ...own, rows: own.rows.slice(1) }, { ...own, rows: own.rows.map((r) => [...r, 1]) }, { ...own, rows: own.rows.map(() => [Number.NaN, 0, 0, 0]) }, { ...own, facts: undefined },
  { ...own, facts: { ...own.facts, rows: own.facts.rows.map(() => [1, 0.5, 0, 0]) } }, { ...own, facts: { ...own.facts, from: undefined } }, null];
for (const bad of bads) assert.equal(ownMorningOf(bad), null);
const counts = Array.from({ length: 6 }, () => [900, 130, 480]);
const based = (base) => ({ ...own, facts: { ...own.facts, base } });
const base = { all: counts, venue: counts, cls: counts, from: "2024-12-01", to: "2026-11-30" };
assert.deepEqual(ownMorningOf(based(base)), based(base), "比べる値（全国・会場・級）はあれば残す");
for (const bad of [null, { ...base, venue: undefined }, { ...base, cls: counts.slice(1) }, { ...base, all: counts.map(() => [1, 0.5, 0]) }, { ...base, to: undefined }]) assert.equal(ownMorningOf(based(bad)), null);

const plan = planOf([race(1, { own }), race(2, { own: bads[0] }), race(3, { own: null })]);
assert.equal(plan.rows.length, 3, "形が違っても朝の行は残る");
assert.deepEqual(plan.rows.map((r) => r[OWN_COLUMN]), [own, null, null], "キーは全行に明示する");
assert.equal(plan.ownInvalid, 1, "計算していない（null）は形の違いに数えない");
assert.equal(OWN_COLUMN in planOf([race(1)]).rows[0], false, "own を出さない古い版では列を付けない");

/** 無い列を含む本文に PGRST204 を1列ずつ返す偽の client */
function fakeClient(missing) {
  const calls = [];
  return { calls, from: () => ({ upsert: (rows) => ({ select: async () => {
    calls.push(rows);
    const c = missing.find((m) => rows.some((r) => m in r));
    return c ? { data: null, error: { code: "PGRST204", message: `Could not find the '${c}' column of 'outer_alert_predictions' in the schema cache` } } : { data: rows, error: null };
  } }) }) };
}
for (const [missing, calls] of [[[], 1], [[OWN_COLUMN], 2], [[X_COLUMN, OWN_COLUMN], 3]]) {
  const c = fakeClient(missing);
  assert.equal(await writeRows(c, plan.rows), 3);
  assert.equal(c.calls.length, calls);
  assert.deepEqual([X_COLUMN, OWN_COLUMN].filter((k) => k in c.calls.at(-1)[0]), [X_COLUMN, OWN_COLUMN].filter((k) => !missing.includes(k)), "無い列だけを除く");
}

// 1日分（216行、2回に分けて書く）: 列が無い DB でも全行が入り、ほかの列は列がある時と同じ。1回目で分かれば2回目は付けずに書く
const day = Array.from({ length: 216 }, (_, i) => ({ ...plan.rows[0], race_id: `2026-12-30-${String(Math.floor(i / 12) + 1).padStart(2, "0")}-${String((i % 12) + 1).padStart(2, "0")}` }));
const before = fakeClient([OWN_COLUMN]);
assert.equal(await writeRows(before, day), 216);
assert.deepEqual(before.calls.map((c) => c.length), [200, 200, 16]);
assert.deepEqual(before.calls.slice(1).flat(), day.map(({ [OWN_COLUMN]: _own, ...rest }) => rest));
// 列が無い以外の失敗は、列を外して続けずに止める
const broken = { from: () => ({ upsert: () => ({ select: async () => ({ data: null, error: { code: "42501", message: "permission denied for column own_morning" } }) }) }) };
await assert.rejects(writeRows(broken, plan.rows), /permission denied/);

// RPC の返り: 回数があれば数にし、無い版（マイグレーション前）ではキーを作らない（predict.py が「無い」と見分ける）
const part = (sa) => ({ first: {}, monthly: [], course: [], recent: [], rookie_runs: [], st_all: [sa] });
assert.deepEqual(mergeHistory([part({ r: 1, m: "2026-11", c: 1, st_n: "2", st_sum: "0.3", fin_n: "5", w1: "1", t3: "3" })]).st_all[0], { r: 1, m: "2026-11", c: 1, st_n: 2, st_sum: 0.3, fin_n: 5, w1: 1, t3: 3 });
assert.equal("fin_n" in mergeHistory([part({ r: 1, m: "2026-11", c: 1, st_n: 2, st_sum: 0.3 })]).st_all[0], false);
console.log("verify-outer-alert-own-morning: OK");
