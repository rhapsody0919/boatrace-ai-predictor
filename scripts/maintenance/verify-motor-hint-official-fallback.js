// モーター2連率の行の「?」（termHints.motor）が、公式の値に落ちた艇の扱い（「公式」の印・最良の比べ合いから外す）を4言語の全文で説明していることを守る（定義の統一 E-1 の後続）
import assert from "node:assert/strict";
import ja from "../../src/locales/ja/common.json" with { type: "json" };
import en from "../../src/locales/en/common.json" with { type: "json" };
import ko from "../../src/locales/ko/common.json" with { type: "json" };
import zhTW from "../../src/locales/zh-TW/common.json" with { type: "json" };

const EXPECTED = [
  [
    "ja",
    ja,
    "数値が高いほど調子の良いモーターとされます。当サイトが過去90日（入れ替え後の分のみ）で出した値で、公式の出走表のモーター2連率とは値が違います。過去90日に走がなく自社の値が出ない艇は、公式の値の下に「公式」と書き、定義が違うため最良（金の枠）の比べ合いから外します",
  ],
  [
    "en",
    en,
    "A higher figure suggests a motor in good condition. This is our own figure over the last 90 days (since the motor swap only), so it differs from the motor top-2 rate on the official race card. A boat with no runs in the past 90 days shows the official value with \"Official\" under it, and is left out of the best (gold frame) comparison because the definition differs",
  ],
  [
    "ko",
    ko,
    "수치가 높을수록 컨디션이 좋은 모터로 평가됩니다. 당사가 최근 90일(모터 교체 이후분만)로 낸 값이라 공식 출주표의 모터 2연대율과는 값이 다릅니다. 최근 90일에 출주가 없어 이 사이트의 값이 없는 보트는 공식 값 아래에 「공식」이라고 적고, 정의가 달라 최고(금 테두리) 비교에서 제외합니다",
  ],
  [
    "zh-TW",
    zhTW,
    "數值越高，代表馬達狀態越好。這是本站以過去90天（僅限更換馬達後）算出的值，與官方出走表的馬達2連率不同。過去90天沒有出賽、本站沒有數值的艇，會在官方數值下方標示「官方」，因定義不同而不列入最佳（金框）的比較",
  ],
];

const countValues = (node, text) =>
  typeof node === "string"
    ? Number(node === text)
    : Object.values(node ?? {}).reduce((n, v) => n + countValues(v, text), 0);

for (const [lang, json, expected] of EXPECTED) {
  assert.equal(json.termHints.motor, expected, `${lang}: termHints.motor が期待の全文と違う`);
  // 同じ説明の写しを別の場所に置かない（片方だけ直って食い違うため）。説明の置き場は termHints.motor の1か所
  assert.equal(countValues(json, expected), 1, `${lang}: 同じ説明が termHints.motor 以外にもある`);
}
console.log("OK: モーター2連率の「?」の全文に、公式に落ちた艇の扱いの説明がある（4言語・置き場は1か所）");
