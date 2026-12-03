#!/usr/bin/env node
/**
 * 「AI用にコピー」の結果つきのコピー（G1 作り直し 5/5）の、結果と払戻金の節と質問の文を守る。
 *
 * src/components/race/aiCopyResultText.js を import して関数を呼び、実際の locale（ja / en / ko / zh-TW）で確かめる。DB 接続は不要。
 *   1. 結果の節: 着順（返還艇を外す）・決まり手・払戻金（結果タブと同じ derivePayoutInfo の行）が出る。順序と記号は結果タブと同じ
 *   2. 結果が確定していない・中止のレースは null（結果の無いコピーを作らない）
 *   3. 不成立は着順を書かず「不成立」、払戻が無いときは「未公開」と書く（空欄にしない）
 *   4. 質問: 書き出しは集計を入れたかで変わり、「材料と結果を見比べる」依頼・末尾の「原因は断定しない」・保証しない断りが付く。予想・買い目を求めない
 *   5. キーや {{ }} がそのまま出ない。帯に置く「投票は20歳以上」の訳（home.aiIntro.ageNotice）が4言語にある
 */
import { createRequire } from "node:module";
import { register } from "node:module";

const require = createRequire(import.meta.url);
// 拡張子の無い相対 import（vite の書き方）を Node で解くため、renderJsx.js の module hooks を使う
register(new URL("../lib/renderJsx.js", import.meta.url));
const { buildResultSection, buildResultParts } = await import("../../src/components/race/aiCopyResultText.js");

const LANGS = ["ja", "en", "ko", "zh-TW"];
const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
};

const lookup = (dict, key) =>
  key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), dict);
const makeT = (dict) => (key, params = {}) => {
  const found = lookup(dict, key);
  if (typeof found !== "string") return typeof params === "string" ? params : key;
  return found.replace(/\{\{(\w+)\}\}/g, (_, n) => (params[n] === undefined ? `{{${n}}}` : String(params[n])));
};

const players = [
  { number: 1, name: "山田　太郎" },
  { number: 2, name: "鈴木　一郎" },
  { number: 3, name: "佐藤　次郎" },
  { number: 4, name: "高橋　三郎" },
  { number: 5, name: "田中　四郎" },
  { number: 6, name: "伊藤　五郎" },
];
const finished = {
  finished: true,
  isCancelled: false,
  raceStatus: "normal",
  rank1: 2,
  rank2: 5,
  rank3: 3,
  rank4: 1,
  rank5: 4,
  rank6: 6,
  winningTechnique: "まくり",
  payoutRows: [
    { typeKey: "trifecta", boats: [2, 5, 3], separator: "-", amount: 2350, status: "paid", popularity: 4 },
    { typeKey: "win", boats: [2], separator: "", amount: 560, status: "paid", popularity: null },
  ],
};

// 1. ja の結果の節
const ja = makeT(require("../../src/locales/ja/common.json"));
const section = buildResultSection(ja, { result: finished, players });
check("結果の節の見出し", section?.startsWith("## 結果と払戻金\n"), section);
check("着順は rank1〜6 の順で名前つき（全角空白は半角に）", section?.includes("- 着順: 1着 2号艇 鈴木 一郎 / 2着 5号艇 田中 四郎 / 3着 3号艇 佐藤 次郎 / 4着 1号艇 山田 太郎"), section);
check("決まり手の行", /- 決まり手: .*まくり/.test(section ?? ""), section);
check("払戻は券種・組・金額・人気（結果タブと同じ行）", section?.includes("  - 3連単: 2-5-3 ¥2,350 (4人気)"), section);
check("単勝は人気なしでも金額を出す", section?.includes("  - 単勝: 2 ¥560"), section);

// 2. 確定前・中止は null
check("確定前は null", buildResultSection(ja, { result: { ...finished, finished: false }, players }) === null);
check("中止は null", buildResultSection(ja, { result: { ...finished, isCancelled: true }, players }) === null);
check("結果が無いときは null", buildResultSection(ja, { result: null, players }) === null);
check("結果が無いときは parts も null", buildResultParts(ja, { result: null, players }) === null);

// 返還艇は着順から外し、別の行に書く
const refund = buildResultSection(ja, { result: { ...finished, raceStatus: "partial_refund", refundBoats: [6] }, players }) ?? "";
check("返還艇は着順に入れない", !/- 着順:.*6号艇/.test(refund), refund);
check("返還艇の行", /- 返還艇あり: 6号艇/.test(refund), refund);

// 3. 不成立・払戻なし
const noRace = buildResultSection(ja, { result: { ...finished, raceStatus: "no_race", rank1: null, payoutRows: null, payouts: {} }, players }) ?? "";
check("不成立は着順の行を出さない", !noRace.includes("- 着順:"), noRace);
const noPayout = buildResultSection(ja, { result: { ...finished, payoutRows: null, payouts: null }, players }) ?? "";
check("払戻が無いときは未公開と書く", /- 払戻金: .+/.test(noPayout) && !noPayout.includes("¥"), noPayout);

// 4. 質問
const parts = buildResultParts(ja, { result: finished, players });
check("parts は節を持つ", parts?.section === section);
const withResearch = parts?.buildPrompt(true) ?? "";
const tableOnly = parts?.buildPrompt(false) ?? "";
check("集計ありの書き出し", withResearch.startsWith("上記はボートレースの出走表データと龍神レーダーの集計、そのレースの結果と払戻金です。"), withResearch);
check("集計なしの書き出し", tableOnly.startsWith("上記はボートレースの出走表データと、そのレースの結果と払戻金です。") && !tableOnly.includes("龍神レーダー"), tableOnly);
check("材料と結果を見比べる依頼", withResearch.includes("材料と結果を見比べて、材料どおりだった点と違った点をデータに沿って並べてください。"), withResearch);
check("質問の末尾は原因を断定させない", withResearch.includes("結果の原因は断定しないでください。\n\n"), withResearch);
check("末尾に保証しない断り", withResearch.endsWith("結果を保証するものではありません。AI の回答も同じです。"), withResearch);
check("予想・買い目を求めない", !/予想してください|買うべき|おすすめ|何が効いた/.test(withResearch), withResearch);

// 5. 全言語でキー・{{ }} が残らない。年齢の断りの訳がある
for (const lang of LANGS) {
  const dict = require(`../../src/locales/${lang}/common.json`);
  const t = makeT(dict);
  const text = [buildResultSection(t, { result: finished, players }), buildResultParts(t, { result: finished, players })?.buildPrompt(true)].join("\n");
  check(`${lang}: キーや {{ }} が残らない`, !/\{\{|\b(aiCopy|result|analysis)\.[A-Za-z]/.test(text), text);
  check(`${lang}: 結果の節の見出しが訳されている`, text.includes(dict.aiCopy.resultHeading), text);
  check(`${lang}: 年齢の断りの訳がある`, /20/.test(lookup(dict, "home.aiIntro.ageNotice") ?? ""));
}

if (failures.length > 0) {
  console.error(`結果つきのコピーの文が崩れている:\n${failures.map((f) => `  - ${f}`).join("\n")}`);
  process.exit(1);
}
console.log("OK: 結果つきのコピーの結果の節・質問は、全言語で決まりどおり");
