// 締切前の再予想（5・6号艇アラート、ADR-0117）の木の JS の評価が、研究の Python（LightGBM）と同じ値になること: 本番に置く7本の木（dump_model の JSON）で、固定のレースの1着の生スコア・確率、2着・3着の段の seed ごとの生スコア、2着の確率、3連単120組が 1e-9 以内で一致し、manifest の sha256 が JSON と合うこと
//
// 木と固定データは非公開（研究のモデル）なので repo に置かない。木の版を変えるたびに手元で回す:
//   node scripts/maintenance/verify-outer-alert-live-models.js --models <live の dir> --fixture <late-cp-fixture.json>
// 固定データは scripts/analysis/stage1-condition-search/late_update.py の fixture が作る。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compileModel } from "../../src/pure/lgbmTreeEval.js";
import { stageRows } from "../../src/pure/outerAlertLiveStages.js";
import { conditionalProbabilities, trifectaProbabilities, winProbabilities } from "../../src/pure/outerAlertLiveTrifecta.js";

const arg = (name) => {
  const at = process.argv.indexOf(name);
  if (at < 0 || !process.argv[at + 1]) throw new Error(`${name} <path> が要る（木と固定データは非公開で repo に無い）`);
  return process.argv[at + 1];
};
const dir = arg("--models");
const fx = JSON.parse(readFileSync(arg("--fixture"), "utf8"));
const man = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));

const TOL = 1e-9;
const load = (name) => {
  const body = readFileSync(join(dir, name));
  const sha = createHash("sha256").update(body).digest("hex");
  assert.equal(sha, man.models[name]?.sha256, `${name}: sha256 が manifest と違う`);
  return compileModel(JSON.parse(body.toString("utf8")));
};
const models = { win: load(man.win_model), s2: man.cond_models.s2.map(load), s3: man.cond_models.s3.map(load) };
// 研究の固定データの元の .txt と、dump の元が同じであること
for (const [name, m] of Object.entries(man.models)) {
  assert.equal(m.source_sha256, fx.meta.models.sha256[name.replace(".json", ".txt")], `${name}: 元の .txt が固定データのモデルと違う`);
}

const nan = (v) => (v === null ? NaN : v);
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= TOL, `${what}: 期待 ${b}・実際 ${a}（差 ${a - b}）`);
const closeAll = (a, b, what) => {
  assert.equal(a.length, b.length, `${what}: 数`);
  a.forEach((v, i) => close(v, b[i], `${what}[${i}]`));
};
const sameRows = (a, b, what) => a.forEach((row, i) => row.forEach((v, c) => assert.ok(Object.is(v, nan(b[i][c])), `${what} 行${i} 列${c}: 期待 ${b[i][c]}・実際 ${v}`)));

let maxDiff = 0;
for (const r of fx.races) {
  const x = r.X.map((row) => row.map(nan));
  const { raw, p } = winProbabilities(models.win, x);
  closeAll(raw, r.win_raw, `${r.race_id} 1着の生スコア`);
  closeAll(p, r.win_p, `${r.race_id} 1着の確率`);
  for (const [key, cond] of [["s2_cond_w1", [0]], ["s3_cond_w1_j2", [0, 1]]]) {
    const ref = r[key];
    assert.deepEqual(stageRows(x, p, cond).cand.map((b) => b + 1), ref.cand, `${r.race_id} ${key} の候補`);
    sameRows(stageRows(x, r.win_p, cond).rows, ref.F, `${r.race_id} ${key} の列`);
    const got = conditionalProbabilities(cond.length === 1 ? models.s2 : models.s3, x, p, cond);
    got.rawBySeed.forEach((rs, s) => closeAll(rs, ref.raw_by_seed[s], `${r.race_id} ${key} seed${s} の生スコア`));
  }
  const t = trifectaProbabilities(models, x);
  t.q2.forEach((q, w) => closeAll(q, r.q2[String(w + 1)], `${r.race_id} 1着${w + 1}号艇のときの2着`));
  assert.equal(Object.keys(t.trifecta).length, 120, `${r.race_id} 120組`);
  for (const [combo, v] of Object.entries(r.trifecta)) {
    close(t.trifecta[combo], v, `${r.race_id} ${combo}`);
    maxDiff = Math.max(maxDiff, Math.abs(t.trifecta[combo] - v));
  }
  close(Object.values(t.trifecta).reduce((s, v) => s + v, 0), 1, `${r.race_id} 120組の和`);
}
console.log(`verify-outer-alert-live-models: OK（${fx.races.length}レース・木 ${Object.keys(man.models).length}本、120組の差の最大 ${maxDiff.toExponential(2)}）`);
