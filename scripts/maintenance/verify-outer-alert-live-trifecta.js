// 締切前の再予想（5・6号艇アラート）の3連単120組の組み立てが研究と同じ規則で動くこと: 1着は sigmoid を6艇で和1に割る、2着・3着は seed ごとに候補で割ってから平均（平均してから割らない）、条件の艇は0、120組は P×Q2×Q3 で和1、binary 以外の木は拒否する（本物の木との一致は verify-outer-alert-live-models.js が手元で見る）
import assert from "node:assert/strict";
import { compileModel } from "../../src/pure/lgbmTreeEval.js";
import { compileVerified, liveModelsFrom, sha256 } from "../lib/outerAlertLiveModels.js";
import { conditionalProbabilities, trifectaProbabilities, winProbabilities } from "../../src/pure/outerAlertLiveTrifecta.js";

// 艇番（列0）だけで葉が決まる木: boat <= 1.5 → a、<= 3.5 → b、それ以外 → c
const leaf = (v, i) => ({ leaf_index: i, leaf_value: v, leaf_count: 10 });
const split = (thr, left, right) => ({
  split_feature: 0, threshold: thr, decision_type: "<=", default_left: true, missing_type: "None",
  internal_count: 30, left_child: left, right_child: right,
});
const model = ([a, b, c], objective = "binary sigmoid:1") => compileModel({
  objective, max_feature_idx: 70, feature_names: [],
  tree_info: [{ tree_structure: split(1.5, leaf(a, 0), split(3.5, leaf(b, 1), leaf(c, 2))) }],
});
const sig = (v, s = 1) => 1 / (1 + Math.exp(-s * v));
const close = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-12, `${what}: 期待 ${b}・実際 ${a}`);
const sum = (xs) => xs.reduce((s, v) => s + v, 0);

// 6艇 × 42列（1着の木の列の数）。列0は艇番、ほかは艇ごとに違う値
const x = [1, 2, 3, 4, 5, 6].map((b) => Array.from({ length: 42 }, (_, i) => (i === 0 ? b : b * 0.1 + i * 0.01)));

// 1着: sigmoid を6艇で和1に割る
const win = model([1.2, -0.4, -1.5]);
const { raw, p } = winProbabilities(win, x);
assert.deepEqual(raw, [1.2, -0.4, -0.4, -1.5, -1.5, -1.5]);
const s = sig(1.2) + 2 * sig(-0.4) + 3 * sig(-1.5);
close(p[0], sig(1.2) / s, "1号艇の1着");
close(sum(p), 1, "1着の和");
// sigmoid の係数を使う
const p2 = winProbabilities(model([1.2, -0.4, -1.5], "binary sigmoid:2"), x).p;
close(p2[0], sig(1.2, 2) / (sig(1.2, 2) + 2 * sig(-0.4, 2) + 3 * sig(-1.5, 2)), "sigmoid:2");
// binary 以外は拒否
assert.throws(() => winProbabilities(model([0, 0, 0], "regression"), x), /binary 以外/);
assert.throws(() => conditionalProbabilities([], x, p, [0]), /条件つきの木が無い/);

// 2着の段（1着=1号艇）: 2 seed で、割ってから平均。平均してから割る物とは値が違う組にする
const seeds = [model([0, 2.0, -2.0]), model([0, -3.0, 3.0])];
const { q, cand } = conditionalProbabilities(seeds, x, p, [0]);
assert.deepEqual(cand, [1, 2, 3, 4, 5]);
assert.equal(q[0], 0, "条件の艇は0");
close(sum(q), 1, "2着の和");
const perSeed = [[2.0, -2.0], [-3.0, 3.0]].map(([b, c]) => {
  const v = [b, b, c, c, c].map((r) => sig(r));
  return v.map((t) => t / sum(v));
});
close(q[1], (perSeed[0][0] + perSeed[1][0]) / 2, "割ってから平均");
const avgFirst = [2.0, -2.0].map((_, k) => (sig([2.0, -2.0][k]) + sig([-3.0, 3.0][k])) / 2);
const avgThenNorm = avgFirst[0] / (2 * avgFirst[0] + 3 * avgFirst[1]);
assert.ok(Math.abs(q[1] - avgThenNorm) > 1e-6, "平均してから割る物と区別できる組であること");

// 3着の段（1着=1号艇・2着=3号艇）: 2艇が0
const q3 = conditionalProbabilities(seeds, x, p, [0, 2]).q;
assert.equal(q3[0], 0);
assert.equal(q3[2], 0);
close(sum(q3), 1, "3着の和");

// 120組
const t = trifectaProbabilities({ win, s2: seeds, s3: [model([0.3, -0.2, 0.5])] }, x);
const keys = Object.keys(t.trifecta);
assert.equal(keys.length, 120);
assert.equal(new Set(keys).size, 120);
assert.ok(keys.every((k) => /^[1-6]-[1-6]-[1-6]$/.test(k) && new Set(k.split("-")).size === 3), "組の名前は重ならない3艇");
close(sum(Object.values(t.trifecta)), 1, "120組の和");
const q3For = conditionalProbabilities([model([0.3, -0.2, 0.5])], x, t.p, [3, 0]).q;
close(t.trifecta["4-1-6"], t.p[3] * t.q2[3][0] * q3For[5], "4-1-6 は P×Q2×Q3");
t.q2.forEach((row, w) => {
  assert.equal(row[w], 0, `1着${w + 1}号艇のときの2着に自分は入らない`);
  close(sum(row), 1, `1着${w + 1}号艇のときの2着の和`);
});

// 木の読み込み: manifest の sha256 と合うときだけ変換し、違えば throw。manifest の欠けも throw
const dumpOf = (leaves) => Buffer.from(JSON.stringify({
  objective: "binary sigmoid:1", max_feature_idx: 70, feature_names: [],
  tree_info: [{ tree_structure: split(1.5, leaf(leaves[0], 0), split(3.5, leaf(leaves[1], 1), leaf(leaves[2], 2))) }],
}));
const files = { "w.json": dumpOf([1.2, -0.4, -1.5]), "a.json": dumpOf([0, 2.0, -2.0]), "b.json": dumpOf([0.3, -0.2, 0.5]) };
const man = {
  version: "live1", win_model: "w.json", cond_models: { s2: ["a.json"], s3: ["b.json"] },
  models: Object.fromEntries(Object.entries(files).map(([n, b]) => [n, { sha256: sha256(b) }])),
};
const loaded = liveModelsFrom(man, (n) => files[n]);
assert.equal(loaded.version, "live1");
assert.deepEqual(winProbabilities(loaded.win, x).raw, raw, "読んだ木は同じ値を返す");
assert.equal(loaded.s2.length, 1);
assert.throws(() => compileVerified("a.json", files["b.json"], man), /sha256 が manifest と違う/);
assert.throws(() => compileVerified("z.json", files["a.json"], man), /sha256 が無い/);
assert.throws(() => liveModelsFrom({ ...man, cond_models: { s2: [], s3: ["b.json"] } }, (n) => files[n]), /cond_models/);
assert.throws(() => liveModelsFrom({ ...man, version: "" }, (n) => files[n]), /version/);

console.log("verify-outer-alert-live-trifecta: OK");
