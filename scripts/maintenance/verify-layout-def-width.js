#!/usr/bin/env node
/**
 * /my の格子の部品の既定の幅（layoutPos.js の sizing の defW）が、span も置き場（pc）も無い item だけを defW の幅で始め、
 * 無い部品は今までの既定（6列）、span を決めた item は span が先、最小より細くはしないことを守る。
 *
 *   node scripts/maintenance/verify-layout-def-width.js
 */
import assert from "node:assert/strict";
import { DEFAULT_W, resolvePositions } from "../../src/pure/layoutPos.js";

const sizing = (card) => (card === "filler" ? { minW: 4, defW: 4 } : card === "wide" ? { minW: 6, defW: 12 } : card === "wideSmallMin" ? { minW: 8, defW: 3 } : { minW: 4 });
// 段の最後の部品は右端まで伸びるので、後ろに同じ幅の部品を置いて、先頭の幅を見る
const widthOf = (item) => resolvePositions([item, { card: "filler" }], sizing)[0].w;
assert.equal(widthOf({ card: "wide" }), 12, "defW の部品は span・pc が無ければ既定で全幅");
assert.equal(widthOf({ card: "plain" }), DEFAULT_W, "defW の無い部品は今までの既定の幅");
assert.equal(widthOf({ card: "wide", span: 1 }), 6, "span を決めた item は span が先（span 1 は4列、最小の6列まで広げる）");
assert.equal(widthOf({ card: "wideSmallMin" }), 8, "defW が最小より細くても最小を下回らない");
assert.equal(widthOf({ card: "wide", pc: { v: 1, x: 0, y: 0, w: 8, h: 6 } }), 8, "置き場（pc）がある item は pc の幅");
console.log("OK: verify-layout-def-width");
