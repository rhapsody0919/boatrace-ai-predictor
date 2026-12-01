// オリジナル展示のパーサーが、欠場の艇の行（1つ目の値が「欠(U+3000)場」で残りが空）を値の全部 null として受け、ほかの形は今までどおり異常にすることを守る
// 実物の形: 2024-07-11 丸亀 1R・2025-01-11 浜名湖 1R（2026-12-02 に公開ファイルを手で取った。V0 の (c) の unrecognized 2件）
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOritenText } from "../lib/boatcast/oritenParser.js";

const head = "data=\n1\t3\n一　周\tまわり足\t直　線\n";
const row = (boat, cols) => `${boat}\t選手\u3000${boat}\t${cols.join("\t")}`;
const file = (row3) =>
  head + [1, 2, 3, 4, 5, 6].map((b) => (b === 3 ? row3 : row(b, ["37.63", "5.67", "6.17"]))).join("\n") + "\n";

test("欠場の艇は値を全部 null にして計測ありのまま読む（丸亀 2024-07-11 1R の形）", () => {
  const r = parseOritenText(file("3\t齋藤　　　勇\t欠　場\t\t"));
  assert.equal(r.status, "measured");
  assert.deepEqual(r.anomalies, []);
  assert.equal(r.rows.length, 6);
  assert.deepEqual(r.rows[2], { boatNumber: 3, racerName: "齋藤勇", values: [null, null, null] });
  assert.deepEqual(r.rows[0].values, [37.63, 5.67, 6.17]);
});

// 2項目の会場。定時の取得で読めなかった97件のうち、(A) 84件は値の列が2つ、(B) 13件は値の列が3つ（窓口の読み取り 2026-12-02）
const head2 = "data=\n1\t2\n一　周\t直　線\n";
const file2 = (row3) =>
  head2 + [1, 2, 3, 4, 5, 6].map((b) => (b === 3 ? row3 : row(b, ["37.63", "6.17"]))).join("\n") + "\n";

test("2項目の会場の欠場は、値の列が2つでも3つでも項目数ぶんの null で読む", () => {
  for (const absentRow of ["3\t井上　　恵一\t欠　場\t", "3\t井上　　恵一\t欠　場\t\t"]) {
    const r = parseOritenText(file2(absentRow));
    assert.equal(r.status, "measured", absentRow);
    assert.deepEqual(r.rows[2].values, [null, null], absentRow);
  }
});

test("欠場でない行の列数の違いは今までどおり異常", () => {
  const r = parseOritenText(file2("3\t選手\t37.63\t6.17\t"));
  assert.equal(r.status, "unrecognized");
  assert.match(r.anomalies[0], /列数/);
});

test("欠場のほかの形は今までどおり異常（unrecognized）", () => {
  for (const bad of ["3\t選手\t欠　場\t5.67\t", "3\t選手\t失　格\t\t", "3\t選手\t\t\t", "3\t選手\t37.63\t欠　場\t"]) {
    const r = parseOritenText(file(bad));
    assert.equal(r.status, "unrecognized", bad);
    assert.match(r.anomalies[0], /値が数値でも欠測表記でもありません/, bad);
  }
});

test("欠場の無いファイルの読みは変わらない（--.-- は欠測）", () => {
  const r = parseOritenText(file(row(3, ["--.--", "5.53", "6.23"])));
  assert.equal(r.status, "measured");
  assert.deepEqual(r.rows[2].values, [null, 5.53, 6.23]);
});
