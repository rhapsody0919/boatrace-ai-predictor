// 推移の図の右端の札の並べ方（endLabelLayout）: 近い札を下へずらし、下端で押し返し、群の間をあける
import assert from "node:assert/strict";
import { endLabelLayout } from "../../src/pure/endLabelLayout.js";

const ys = (out) => out.map((e) => [e.id, e.yy]);

// 離れた札は線の最後の点の高さのまま。上から順に並べる
assert.deepEqual(
  ys(
    endLabelLayout([
      { id: "b", y: 80 },
      { id: "a", y: 10 },
    ]),
  ),
  [
    ["a", 10],
    ["b", 80],
  ],
);
// 近い札は前の札から gap だけ下へ
assert.deepEqual(
  ys(
    endLabelLayout(
      [
        { id: 1, y: 50 },
        { id: 2, y: 52 },
        { id: 3, y: 53 },
      ],
      { gap: 13 },
    ),
  ),
  [
    [1, 50],
    [2, 63],
    [3, 76],
  ],
);
// 下端を越えたら下から押し返す（数十本でも図の外へ出さない）
assert.deepEqual(
  ys(
    endLabelLayout(
      [
        { id: 1, y: 95 },
        { id: 2, y: 96 },
        { id: 3, y: 97 },
      ],
      { gap: 10, bottom: 100 },
    ),
  ),
  [
    [1, 80],
    [2, 90],
    [3, 100],
  ],
);
// 上端より上には置かない
assert.deepEqual(ys(endLabelLayout([{ id: 1, y: -5 }], { top: 4 })), [[1, 4]]);
// 群が変わる所は groupGap だけ余計にあける（上位5機と下位5機を分けて並べる）
assert.deepEqual(
  ys(
    endLabelLayout(
      [
        { id: "h", y: 50, group: "hi" },
        { id: "l", y: 51, group: "lo" },
      ],
      { gap: 14, groupGap: 6 },
    ),
  ),
  [
    ["h", 50],
    ["l", 70],
  ],
);
// 元の要素の他の値は残す。入力は変えない
const input = [{ id: 1, y: 3, boat: 4 }];
assert.equal(endLabelLayout(input)[0].boat, 4);
assert.equal(input[0].yy, undefined);
console.log("verify-end-label-layout: OK");
