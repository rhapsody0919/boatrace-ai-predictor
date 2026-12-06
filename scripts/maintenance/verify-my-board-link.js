#!/usr/bin/env node
/**
 * ヘッダの「マイボード」の入口を、公開の後・ja だけ・出し分けで off の端末には窓の中だけ出さない、で描くかを照らす。
 *
 * 公開の前に出る・ja 以外で出る・off の端末に窓の中で出ると、spec §4（入口は ja だけ）と §6 の (c)（on と off の比べ）が崩れる。
 *
 *   node scripts/maintenance/verify-my-board-link.js
 */
import assert from "node:assert/strict";
import { myBoardLinkVisible } from "../../src/pure/myArm.js";

const open = { isPublic: true, lng: "ja", arm: "on", today: "2026-12-10", until: "2026-12-31" };

assert.equal(myBoardLinkVisible(open), true, "公開の後・ja・on は出す");
assert.equal(myBoardLinkVisible({ ...open, isPublic: false }), false, "公開の前は出さない");
assert.equal(myBoardLinkVisible({ ...open, lng: "en" }), false, "ja 以外は出さない");
assert.equal(myBoardLinkVisible({ ...open, arm: "off" }), false, "off の端末には窓の中は出さない");
assert.equal(myBoardLinkVisible({ ...open, arm: "off", today: "2027-01-01" }), true, "窓の後は off にも出す");
assert.equal(myBoardLinkVisible({ ...open, arm: null }), true, "組の無い端末（保存できない・窓の後に来た）には出す");

console.log("verify-my-board-link: OK");
