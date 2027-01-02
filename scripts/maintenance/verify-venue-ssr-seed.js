#!/usr/bin/env node
/**
 * 会場の SSR の入切の読み方（読めなければ全部切）と、種が script を壊さず元に戻り、日付・会場が違う HTML を引き継がないことを守る
 *
 * docs/adr/0126。DB・.env は要らない。使い方: node scripts/maintenance/verify-venue-ssr-seed.js
 */
import assert from "node:assert/strict";
import { canHydrateVenue, parseVenueSsrCodes, readVenueSeed, serializeVenueSeed } from "../../src/pure/venueSsr.js";

const codes = (value) => {
  const out = parseVenueSsrCodes(value);
  return [[...out.codes], out.invalid];
};
for (const value of [undefined, null, "", "  "]) assert.deepEqual(codes(value), [[], false], `未設定・空は切: ${value}`);
assert.deepEqual(codes("1, 2,12,24"), [[1, 2, 12, 24], false]);
assert.deepEqual(codes("9,10,19,20"), [[9, 10, 19, 20], false]);
for (const value of ["all", "0", "25", "01", "1,", ",1", "1;2", "1,2,x", "1.5", "-1"]) assert.deepEqual(codes(value), [[], true], `読めなければ全部切: ${value}`);

const seed = { date: "2027-01-03", venueCode: 12, queries: [[["picks", 12], { title: "</script><!--\u2028\u2029", n: 0, x: null }]] };
const text = serializeVenueSeed(seed);
assert.ok(!/[<\u2028\u2029]/.test(text), "script を閉じる字・行の区切りを残さない");
assert.deepEqual(readVenueSeed(text), seed, "読み戻すと同じ値");
for (const broken of [undefined, "", "{", "null", "[]", '{"date":"2027-01-03"}', '{"date":"d","venueCode":"12","queries":[]}', '{"date":1,"venueCode":12,"queries":[]}', '{"date":"d","venueCode":12,"queries":{}}'])
  assert.equal(readVenueSeed(broken), null, `壊れた種は使わない: ${broken}`);

const here = { pathname: "/venue/12", today: "2027-01-03" };
assert.equal(canHydrateVenue(seed, here), true);
assert.equal(canHydrateVenue(seed, { ...here, today: "2027-01-04" }), false, "日付が違えば描き直す");
assert.equal(canHydrateVenue(seed, { ...here, pathname: "/venue/1" }), false, "会場が違えば描き直す");
assert.equal(canHydrateVenue(null, here), false, "種が無ければ引き継がない");
console.log("OK 会場の SSR の入切と種");
