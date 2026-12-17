// 決まり手別の1着率ランキング（src/pure/racerTechniqueRanking.js）の振る舞いを守る:
// コース群（まくり2〜5・まくり差し3〜5・差し2〜4）の足し合わせ、90走の線、同じ率は同じ順位、上位だけ、全国の率。
import assert from "node:assert/strict";
import { TECHNIQUES, buildTechniqueRanking, nationalTechniqueRate } from "../../src/pure/racerTechniqueRanking.js";

const r = (id, course, runs, extra = {}) => ({ racer_id: id, course, runs_365: runs, makuri_365: 0, makurizashi_365: 0, sashi_365: 0, ...extra });
const rows = [
  r(1, 1, 200, { makuri_365: 99 }), // 1コースはどの群にも入らない
  r(1, 2, 50, { makuri_365: 5, sashi_365: 10 }), r(1, 3, 50, { makuri_365: 5, sashi_365: 5, makurizashi_365: 10 }),
  r(2, 4, 100, { makuri_365: 20, sashi_365: 20, makurizashi_365: 10 }),
  r(3, 5, 100, { makuri_365: 20, makurizashi_365: 10 }), r(3, 6, 500, { makuri_365: 400 }), // 6コースはどの群にも入らない
  r(4, 2, 89, { makuri_365: 80 }), // 90走に届かない
];

assert.deepEqual(Object.keys(TECHNIQUES), ["makuri", "makurizashi", "sashi"], "作る決まり手は3つだけ（逃げ・抜きは作らない）");

const makuri = buildTechniqueRanking(rows, { technique: "makuri" });
assert.deepEqual(makuri.map((i) => [i.racerId, i.runs, i.wins, i.rank]), [[2, 100, 20, 1], [3, 100, 20, 1], [1, 100, 10, 3]], "まくり: コース2〜5を足す。1・6コースは入らず、89走の選手は載らない。同じ率は同じ順位");
assert.equal(makuri[2].rate, 0.1);

const mz = buildTechniqueRanking(rows, { technique: "makurizashi" });
assert.deepEqual(mz.map((i) => [i.racerId, i.runs, i.wins]), [[2, 100, 10], [3, 100, 10]], "まくり差し: コース3〜5。選手1は3コースの50走だけで90走に届かず載らない");

const sashi = buildTechniqueRanking(rows, { technique: "sashi" });
assert.deepEqual(sashi.map((i) => [i.racerId, i.runs, i.wins, i.rank]), [[2, 100, 20, 1], [1, 100, 15, 2]], "差し: コース2〜4。選手3は5コースだけで入らない");

assert.deepEqual(buildTechniqueRanking(rows, { technique: "makuri", limit: 1 }).map((i) => i.racerId), [2, 3], "上位だけ（順位が limit 以下。同順位は両方残る）");
assert.deepEqual(buildTechniqueRanking(null, { technique: "sashi" }), [], "行が無ければ空");

const nat = nationalTechniqueRate(rows, "makuri");
assert.equal(nat.runs, 50 + 50 + 100 + 100 + 89, "全国の率の母数は90走未満の選手も含む（コース2〜5の全走）");
assert.equal(nat.wins, 5 + 5 + 20 + 20 + 80);
assert.equal(nationalTechniqueRate([], "sashi"), null);
assert.throws(() => buildTechniqueRanking(rows, { technique: "nige" }), /知らない決まり手/);
console.log("verify-racer-technique-ranking: OK");
