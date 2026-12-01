#!/usr/bin/env node
/**
 * 会場ページの今節のモーターの説明の文に、race_series の grade の生の値（ippan・null）を出さないことを固定する（BOA-1744）。
 * DB 接続は不要（src/pure の meetNameOf を、本番で見た形の行で調べる）。
 * 2026-12-02 の本番で「ippan ＢＯＡＴＢｏｙＣＵＰに使われる46機」「null オールレディース…」と出た
 */
import assert from "node:assert/strict";
import { meetNameOf } from "../../src/pure/venueMeetMotors.js";

assert.equal(meetNameOf({ grade: "ippan", title: "ＢＯＡＴＢｏｙＣＵＰ" }), "BOATBoyCUP", "級を入れず、全角は半角へ寄せる");
assert.equal(
  meetNameOf({ grade: null, title: "オールレディース　ビーナスちゃんカップ" }),
  "オールレディース ビーナスちゃんカップ",
  "grade が null でも null と書かない",
);
assert.equal(meetNameOf({ grade: "G3", title: "サッポロビールカップ" }), "サッポロビールカップ", "G3 でも級は見出しの札に任せる");
assert.equal(meetNameOf({ grade: "ippan", title: null }), null, "題が無ければ null（画面は「今節」）");
assert.equal(meetNameOf({ grade: "ippan", title: "　" }), null, "空白だけの題も null");
console.log("verify-venue-meet-motors-name: OK");
