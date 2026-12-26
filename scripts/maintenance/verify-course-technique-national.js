#!/usr/bin/env node
/**
 * verify-course-technique-national.js - コース別の決まり手の全国の値が、1コースは逃げと「されて負けた」・2〜6コースは1着と「決めて勝った」回数を、1着艇の進入が分かるレース数を分母に数え、0件を書き出さないことを守る。
 */
import assert from "node:assert/strict";
import {
  countCourseTechniques,
  renderCourseTechniqueNational,
} from "../lib/pure/courseTechniqueNational.js";

const races = [
  { tech: "逃げ", wc: 1 },
  { tech: "抜き", wc: 1 },
  { tech: "差し", wc: 2 },
  { tech: "まくり", wc: 3 },
  { tech: "まくり差し", wc: 3 },
  { tech: "抜き", wc: 4 },
  { tech: "まくり", wc: null },
];
const counted = countCourseTechniques(races);
assert.equal(counted.races, 6);
assert.deepEqual(counted.courses[1], { win: 1, sashi: 1, makuri: 1, makurizashi: 1 });
assert.deepEqual(counted.courses[2], { win: 1, sashi: 1, makuri: 0, makurizashi: 0 });
assert.deepEqual(counted.courses[3], { win: 2, sashi: 0, makuri: 1, makurizashi: 1 });
assert.deepEqual(counted.courses[4], { win: 1, sashi: 0, makuri: 0, makurizashi: 0 });
assert.deepEqual(counted.courses[6], { win: 0, sashi: 0, makuri: 0, makurizashi: 0 });

const source = renderCourseTechniqueNational({ from: "2025-12-26", to: "2026-12-25", races });
const written = await import(`data:text/javascript,${encodeURIComponent(source)}`);
assert.deepEqual(written.COURSE_TECHNIQUE_NATIONAL, { from: "2025-12-26", to: "2026-12-25", ...counted });
assert.throws(() => renderCourseTechniqueNational({ from: "a", to: "b", races: [] }));

console.log("OK verify-course-technique-national");
