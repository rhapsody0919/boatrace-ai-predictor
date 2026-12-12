// 朝の予想の書き手 generate-outer-alert.js が、特徴量 x_morning を全行に明示して書き、列が無い本番（マイグレーション前）では「列が無い」エラーだけを理由にその列を除いて書き直し、別のエラーは throw し、x だけが不正なら x_morning を null にして朝の行は書く（締切前の出し直しの準備）
// - toRow: predict.py が m2_cols を出す版では全行に {cols, rows}（不正は null）を付ける。出さない古い版では付けない
// - xError・planWrites: NaN・形の違い・文字の要素を理由つきで検出し、理由ごとに数える。朝の行は残る
// - writeRows: 列がある client はそのまま・PGRST204/42703（列名つき）なら除いて書き直し2バッチ目以降も除く・別のエラーは throw
// 外部接続なし
import assert from "node:assert/strict";
import { X_COLUMN, planWrites, toRow, writeRows, xError } from "../daily/generate-outer-alert.js";

const COLS = ["a", "b"];
const x = Array.from({ length: 6 }, (_, i) => [i, i === 0 ? null : 0.5]);
const base = {
  race_id: "2026-12-12-01-01", racer_ids: [1, 2, 3, 4, 5, 6], p_win: Array(6).fill(1 / 6), p_top2: Array(6).fill(1 / 3), p_top3: Array(6).fill(0.5),
  p_top3_rookie: Array(6).fill(null), is_female_race: false, alert5_band: null, alert6_band: null, p_trifecta: Array(120).fill(1 / 120), cond_top: null,
};
const ctx = { raceDate: "2026-12-12", modelVersion: "v", inputs: {} };

assert.equal(X_COLUMN, "x_morning");
assert.deepEqual(toRow({ ...base, x }, { ...ctx, cols: COLS }).x_morning, { cols: COLS, rows: x });
// 不正な x（形の違い・NaN・文字）は x_morning を null にし、朝の行は書く（throw しない）。キーは常に明示する
for (const bad of [x.slice(1), x.map((r) => [...r, 1]), x.map((r) => r.map(() => "1")), x.map((r, i) => (i === 2 ? [Number.NaN, 1] : r)), null]) {
  const row = toRow({ ...base, x: bad }, { ...ctx, cols: COLS });
  assert.equal(row.x_morning, null);
  assert.ok(X_COLUMN in row && row.race_id === base.race_id);
  assert.ok(xError(bad, COLS));
}
assert.equal(X_COLUMN in toRow(base, ctx), false, "m2_cols が無い古い predictions.json では列を付けない");
assert.match(xError(x.map((r) => r.map(() => Number.NaN)), COLS), /NaN/);
// planWrites は理由を数えて返す（ログに出す）。朝の行は x が不正でも残る
const plan = planWrites({
  predictions: { race_date: "2026-12-12", model_version: "v", m2_cols: COLS, races: [{ ...base, x }, { ...base, race_id: "2026-12-12-01-02", x: [[Number.NaN, 1]] }] },
  raceInputs: new Map([[base.race_id, { boats: [] }], ["2026-12-12-01-02", { boats: [] }]]), startTimes: new Map([[base.race_id, "23:00"], ["2026-12-12-01-02", "23:00"]]), nowMs: Date.parse("2026-12-12T00:00:00+09:00"),
});
assert.equal(plan.rows.length, 2);
assert.deepEqual(plan.xInvalid, { "x が6行でない": 1 });
assert.equal(plan.rows[1].x_morning, null);

/** upsert の呼び出しを記録する偽の client。hasColumn=false なら x_morning を含む本文に PGRST204 を返す */
function fakeClient({ hasColumn, otherError = null }) {
  const calls = [];
  return {
    calls,
    from: (table) => ({
      upsert: (rows) => ({
        select: async () => {
          calls.push({ table, rows });
          if (otherError) return { data: null, error: otherError };
          if (!hasColumn && rows.some((r) => X_COLUMN in r)) return { data: null, error: { code: "PGRST204", message: `Could not find the '${X_COLUMN}' column of 'outer_alert_predictions' in the schema cache` } };
          return { data: rows.map((r) => ({ race_id: r.race_id })), error: null };
        },
      }),
    }),
  };
}
const rows = Array.from({ length: 250 }, (_, i) => ({ ...base, race_id: `r${i}`, [X_COLUMN]: { cols: COLS, rows: x } }));

const withCol = fakeClient({ hasColumn: true });
assert.equal(await writeRows(withCol, rows), 250);
assert.ok(withCol.calls.every((c) => c.rows.every((r) => X_COLUMN in r)), "列があれば x_morning を書く");

const noCol = fakeClient({ hasColumn: false });
assert.equal(await writeRows(noCol, rows), 250);
assert.equal(noCol.calls.length, 3, "1バッチ目は失敗→除いて書き直し、2バッチ目は最初から除く");
assert.ok(noCol.calls.slice(1).every((c) => c.rows.every((r) => !(X_COLUMN in r))));
assert.equal(noCol.calls[2].rows.length, 50);

await assert.rejects(() => writeRows(fakeClient({ hasColumn: true, otherError: { code: "23514", message: "check violation" } }), rows), /check violation/);
// 列名に触れない 42703（別の列の不在）は列の不在と取り違えず throw
await assert.rejects(() => writeRows(fakeClient({ hasColumn: true, otherError: { code: "42703", message: "column foo does not exist" } }), rows), /foo/);
console.log("verify-outer-alert-x-morning: OK");
