#!/usr/bin/env node
/**
 * 画面の CSS を足す・広げる差分が PC（1200px 以上）を考えたか（1200px 以上の幅を分ける @media の節か、頭の注釈の `pc:` の宣言）の判定（pcCssGate.js）を守る（ハーネス 層3b、オーナー 2026-12-16）。
 * 差分に掛けるのは lint-changed.js（CI は --ci）。ここは判定の場面だけを見る（新しい verify は git を呼ばない、guard-weakening）。
 * 場面のパスは実在しない根（R）に置く。実在のパスの文字を書くと guard-weakening がファイルを読む verify と取り違える（#5017 の2回目の赤）。
 * 型と書き方は docs/reference/design-system.md の「PC（1200px 以上）」。
 */
import assert from "node:assert/strict";
import { findPcGaps, hasPcDeclaration, hasPcMedia, isPcSensitiveLine } from "./pcCssGate.js";

const R = "zz-root/";
const gaps = (files) => findPcGaps(files, { root: R });
const f = (path, content, { added = true, addedLines = [] } = {}) => ({ path, added, content, addedLines });

assert.equal(hasPcMedia("@media (min-width: 1200px) { .a {} }"), true);
assert.equal(hasPcMedia("@media (min-width: 1440px) and (max-width: 1799px) { .a {} }"), true);
assert.equal(hasPcMedia("@media (max-width: 1439px) { .a {} }"), true);
assert.equal(hasPcMedia("@media (min-width: 768px) { .a {} }"), false);
assert.equal(hasPcDeclaration("/* 部品の札。\n   pc: 変えない（札は中身の幅） */ .a {}"), true);
assert.equal(hasPcDeclaration("/* pc: */ .a {}"), false);
assert.equal(hasPcDeclaration(".pc-note { color: red }"), false);
assert.equal(isPcSensitiveLine("  max-width: 720px;"), true);
assert.equal(isPcSensitiveLine("  max-width: 40rem;"), true);
assert.equal(isPcSensitiveLine("  max-width: 320px;"), false);
assert.equal(isPcSensitiveLine("@media (max-width: 1439px) {"), false);
assert.equal(isPcSensitiveLine("  min-height: calc(100svh - 72px);"), true);
assert.equal(isPcSensitiveLine("  min-height: 48px;"), false);

// #4867 の前の OuterAlertSection.css（37a267389、スマホの縦並びと画面の高さの場所取りだけ）は止め、後（PC の2列の節）は通す
const OA = `${R}digest/OuterAlertSection.css`;
const before = ".outer-alert { display: grid; gap: 1rem; }\n.outer-alert--top { min-height: calc(100svh - 72px); }\n";
const after = `${before}@media (min-width: 1200px) {\n  .outer-alert { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }\n}\n`;
assert.deepEqual(gaps([f(OA, before)]), [{ path: OA, reason: "新しい CSS" }]);
assert.deepEqual(gaps([f(OA, after)]), []);

assert.deepEqual(gaps([f(`${R}a/A.css`, "/* pc: 1本の列 */ .a {}")]), []);
assert.deepEqual(gaps([f("zz-other/x.css", ".a {}")]), []);
assert.deepEqual(gaps([f(`${R}a/x.js`, ".a {}")]), []);
assert.equal(gaps([f(`${R}a/B.css`, ".b { max-width: 720px }", { added: false, addedLines: [".b { max-width: 720px }"] })]).length, 1);
assert.deepEqual(gaps([f(`${R}a/B.css`, ".b { color: red }", { added: false, addedLines: [".b { color: red }"] })]), []);

console.log("verify-pc-css-declaration: OK（判定の場面）");
