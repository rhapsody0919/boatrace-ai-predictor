#!/usr/bin/env node
/**
 * 承認の記録（docs/design/<slug>/approved.md）に画像を足す差分が、PC（1440 等）の画像か「PC: 対象外（理由）」の印を持つかの判定（pcApprovalGate.js）を守る（ハーネス 層3a、オーナー 2026-12-16）。
 * 差分に掛けるのは lint-changed.js（CI は --ci）。ここは判定の場面だけを見る（新しい verify は git を呼ばない、guard-weakening）。
 * 場面のパスは実在しない根（R）に置く。実在のパスの文字を書くと guard-weakening がファイルを読む verify と取り違える（#5017 の2回目の赤）。
 * 12/10 の AI予想・外枠の承認（f91c88395）は 375px の画像だけを足し、PC の空きが公開まで残った（#4867）。
 */
import assert from "node:assert/strict";
import { findMobileOnlyApprovals, hasPcExemption, isApprovalRecord, isPcImage } from "./pcApprovalGate.js";

const R = "zz-root/";
const REC = `${R}x/mock/approved.md`;
assert.equal(isApprovalRecord(REC, R), true);
assert.equal(isApprovalRecord(`${R}x/APPROVED.md`, R), true);
assert.equal(isApprovalRecord(`${R}x/spec.md`, R), false);
assert.equal(isApprovalRecord(`zz-other/x/approved.md`, R), false);
assert.equal(isApprovalRecord(`${R}approved.md`, R), false);
assert.equal(isPcImage("approved-1440.jpg"), true);
assert.equal(isPcImage("mock-v2-pc.jpg"), true);
assert.equal(isPcImage("zz-img/after-1920-dark.png"), true);
assert.equal(isPcImage("approved-v15-375.jpg"), false);
assert.equal(isPcImage("epcot-375.jpg"), false);
assert.equal(hasPcExemption("- PC: 対象外（向きの決定で、PC も同じ表）"), true);
assert.equal(hasPcExemption("- PC: 対象外"), false);

const one = (addedLines, path = REC) => findMobileOnlyApprovals([{ path, addedLines }], { root: R });
// f91c88395 の足した行（375 だけ）は止め、b05163307（375 と 1440）・b767d1c16（スマホと PC）の形は通す
assert.equal(one(["- 画像（375px、ライト。オーナーに見せた4枚を上から順に並べた）: [approved-v15-375.jpg](approved-v15-375.jpg)"]).length, 1);
assert.deepEqual(one(["- 画像: [approved-375.jpg](approved-375.jpg)・[approved-1440.jpg](approved-1440.jpg)"]), []);
assert.deepEqual(one(["オーナーがモック v2（[スマホ](mock-v2-mobile.jpg)・[PC](mock-v2-pc.jpg)）を承認した"]), []);
assert.deepEqual(one(["- 画像: [a](decided-375.jpg)", "- PC: 対象外（文の決定だけ）"]), []);
assert.deepEqual(one(["- 承認日: 2026-12-16"]), []);
assert.deepEqual(one(["![a](x-375.png)"], `${R}x/spec.md`), []);

console.log("verify-pc-approval-images: OK（判定の場面）");
