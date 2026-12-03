#!/usr/bin/env node
/**
 * 「AI用にコピー」の結果つきのコピー（G1 作り直し 5/5）の、結果と払戻金の節と質問の文の全文を、直書きの期待で守る。
 *
 * src/components/race/aiCopyResultText.js を import して関数を呼び、実際の locale で組んだ全文を、この verify に直書きした文と完全一致で見る
 * （訳の JSON から期待を作らない。訳の値と組み立ての両方を縛る）。DB 接続は不要。
 *   1. ja: 通常の確定（7券種・同着なし・人気つき）・返還艇あり（着順から外す・不成立・特払・金額なし）・不成立・払戻なし・旧列だけ・選手名なしの全文
 *   2. 確定前・中止・結果なしは null（結果の無いコピーを作らない）
 *   3. 質問: 書き出しは集計を入れたかで変わり、「材料と結果を見比べる」依頼・末尾「結果の原因は断定しないでください」・保証しない断りが付く（ja・en・ko・zh-TW の全文）
 *   4. 帯に置く「投票は20歳以上」の訳（home.aiIntro.ageNotice）が4言語とも決まりの文
 *   5. 4言語の訳の全ての値に、予想・買い目・原因の断定を AI に求める語や的中の保証の語が無い
 */
import assert from "node:assert/strict";
import { createRequire, register } from "node:module";

const require = createRequire(import.meta.url);
// 拡張子の無い相対 import（vite の書き方）を Node で解くため、renderJsx.js の module hooks を使う
register(new URL("../lib/renderJsx.js", import.meta.url));
const { buildResultSection, buildResultParts } = await import("../../src/components/race/aiCopyResultText.js");

const lookup = (dict, key) =>
  key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), dict);
// 訳のキーが無いときは、キーの文字列がそのまま出て完全一致が落ちる（i18next の既定と同じ）
const makeT = (dict) => (key, params = {}) => {
  const found = lookup(dict, key);
  if (typeof found !== "string") return typeof params === "string" ? params : key;
  return found.replace(/\{\{(\w+)\}\}/g, (_, n) => (params[n] === undefined ? `{{${n}}}` : String(params[n])));
};
// 訳は静的なパスで読む（データの場所を機械が見つけられる形にする）
const LOCALES = {
  ja: require("../../src/locales/ja/common.json"),
  en: require("../../src/locales/en/common.json"),
  ko: require("../../src/locales/ko/common.json"),
  "zh-TW": require("../../src/locales/zh-TW/common.json"),
};
const tOf = (lang) => makeT(LOCALES[lang]);

const players = [
  { number: 1, name: "山田　太郎" },
  { number: 2, name: "鈴木　一郎" },
  { number: 3, name: "佐藤　次郎" },
  { number: 4, name: "高橋　三郎" },
  { number: 5, name: "田中　四郎" },
  { number: 6, name: "伊藤　五郎" },
];
const paid = (typeKey, boats, separator, amount, popularity = null) => ({ typeKey, boats, separator, amount, status: "paid", popularity });
const rows = [
  paid("trifecta", [2, 5, 3], "-", 2350, 4),
  paid("trio", [2, 3, 5], "=", 580, 2),
  paid("exacta", [2, 5], "-", 910, 3),
  paid("quinella", [2, 5], "=", 280, 1),
  paid("wide", [2, 5], "=", 200, 1),
  paid("wide", [2, 3], "=", 330, 3),
  paid("win", [2], "", 380),
  paid("place", [2], "", 120),
  paid("place", [5], "", 100),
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
  payoutRows: rows,
};
const noRanks = { rank1: null, rank2: null, rank3: null, rank4: null, rank5: null, rank6: null };

const failures = [];
const same = (name, actual, expected) => {
  try {
    assert.strictEqual(actual, expected);
  } catch {
    failures.push(`${name}\n    実際: ${JSON.stringify(actual)}\n    期待: ${JSON.stringify(expected)}`);
  }
};

// 1. ja の全文
const JA_SECTION = [
  "## 結果と払戻金",
  "- 着順: 1着 2号艇 鈴木 一郎 / 2着 5号艇 田中 四郎 / 3着 3号艇 佐藤 次郎 / 4着 1号艇 山田 太郎 / 5着 4号艇 高橋 三郎 / 6着 6号艇 伊藤 五郎",
  "- 決まり手: まくり",
  "- 払戻金:",
  "  - 3連単: 2-5-3 ¥2,350 (4人気)",
  "  - 3連複: 2=3=5 ¥580 (2人気)",
  "  - 2連単: 2-5 ¥910 (3人気)",
  "  - 2連複: 2=5 ¥280 (1人気)",
  "  - 拡連複: 2=5 ¥200 (1人気)",
  "  - 拡連複: 2=3 ¥330 (3人気)",
  "  - 単勝: 2 ¥380",
  "  - 複勝: 2 ¥120",
  "  - 複勝: 5 ¥100",
].join("\n");
const JA_PROMPT_RESEARCH = [
  "上記はボートレースの出走表データと龍神レーダーの集計、そのレースの結果と払戻金です。材料と結果を見比べて、材料どおりだった点と違った点をデータに沿って並べてください。結果の原因は断定しないでください。",
  "",
  "※過去の実績の値で、結果を保証するものではありません。AI の回答も同じです。",
].join("\n");
const JA_PROMPT_TABLE = [
  "上記はボートレースの出走表データと、そのレースの結果と払戻金です。材料と結果を見比べて、材料どおりだった点と違った点をデータに沿って並べてください。結果の原因は断定しないでください。",
  "",
  "※過去の実績の値で、結果を保証するものではありません。AI の回答も同じです。",
].join("\n");
const ja = tOf("ja");
const jaParts = buildResultParts(ja, { result: finished, players });
same("ja: 通常の確定の節", buildResultSection(ja, { result: finished, players }), JA_SECTION);
same("ja: parts の節は buildResultSection と同じ", jaParts?.section, JA_SECTION);
same("ja: 集計ありの質問", jaParts?.buildPrompt(true), JA_PROMPT_RESEARCH);
same("ja: 集計なしの質問", jaParts?.buildPrompt(false), JA_PROMPT_TABLE);
same(
  "ja: 返還艇あり（着順から外し別の行・不成立・特払・金額なし）",
  buildResultSection(ja, {
    result: {
      ...finished,
      raceStatus: "partial_refund",
      refundBoats: [6],
      rank6: null,
      payoutRows: [
        rows[0],
        { typeKey: "win", boats: [], separator: "", amount: null, status: "no_race", popularity: null },
        { typeKey: "exacta", boats: [], separator: "-", amount: null, status: "special", popularity: null },
        { typeKey: "quinella", boats: [2, 5], separator: "=", amount: null, status: "no_amount", popularity: null },
      ],
    },
    players,
  }),
  [
    "## 結果と払戻金",
    "- 着順: 1着 2号艇 鈴木 一郎 / 2着 5号艇 田中 四郎 / 3着 3号艇 佐藤 次郎 / 4着 1号艇 山田 太郎 / 5着 4号艇 高橋 三郎",
    "- 返還艇あり: 6号艇",
    "- 決まり手: まくり",
    "- 払戻金:",
    "  - 3連単: 2-5-3 ¥2,350 (4人気)",
    "  - 単勝: 不成立（返還）",
    "  - 2連単: 特払 —",
    "  - 2連複: 2=5 —",
  ].join("\n"),
);
same(
  "ja: 返還艇が着順に残っていても外す",
  buildResultSection(ja, { result: { ...finished, raceStatus: "partial_refund", refundBoats: [6], payoutRows: [rows[0]] }, players }),
  [
    "## 結果と払戻金",
    "- 着順: 1着 2号艇 鈴木 一郎 / 2着 5号艇 田中 四郎 / 3着 3号艇 佐藤 次郎 / 4着 1号艇 山田 太郎 / 5着 4号艇 高橋 三郎",
    "- 返還艇あり: 6号艇",
    "- 決まり手: まくり",
    "- 払戻金:",
    "  - 3連単: 2-5-3 ¥2,350 (4人気)",
  ].join("\n"),
);
same(
  "ja: 不成立は着順を書かず全券種を不成立にする",
  buildResultSection(ja, { result: { ...finished, raceStatus: "no_race", ...noRanks, winningTechnique: null, payoutRows: null, payouts: {} }, players }),
  [
    "## 結果と払戻金",
    "- レース不成立・全額返還",
    "- 払戻金:",
    "  - 3連単: 不成立（返還）",
    "  - 3連複: 不成立（返還）",
    "  - 2連単: 不成立（返還）",
    "  - 2連複: 不成立（返還）",
    "  - 拡連複: 不成立（返還）",
    "  - 単勝: 不成立（返還）",
    "  - 複勝: 不成立（返還）",
  ].join("\n"),
);
same(
  "ja: 払戻が無いときは未取得と書く",
  buildResultSection(ja, { result: { ...finished, payoutRows: null, payouts: null }, players }),
  [
    "## 結果と払戻金",
    "- 着順: 1着 2号艇 鈴木 一郎 / 2着 5号艇 田中 四郎 / 3着 3号艇 佐藤 次郎 / 4着 1号艇 山田 太郎 / 5着 4号艇 高橋 三郎 / 6着 6号艇 伊藤 五郎",
    "- 決まり手: まくり",
    "- 払戻金: 未取得",
  ].join("\n"),
);
same(
  "ja: 払戻明細が無いときは旧の列から結果タブと同じ行にする",
  buildResultSection(ja, {
    result: { ...finished, payoutRows: null, payouts: { sanrentan: { boats: [2, 5, 3], amount: 2350, popularity: 4 }, win: { boat: 2, amount: 380 } } },
    players,
  }),
  [
    "## 結果と払戻金",
    "- 着順: 1着 2号艇 鈴木 一郎 / 2着 5号艇 田中 四郎 / 3着 3号艇 佐藤 次郎 / 4着 1号艇 山田 太郎 / 5着 4号艇 高橋 三郎 / 6着 6号艇 伊藤 五郎",
    "- 決まり手: まくり",
    "- 払戻金:",
    "  - 3連単: 2-5-3 ¥2,350 (4人気)",
    "  - 単勝: 2 ¥380",
  ].join("\n"),
);
same(
  "ja: 選手名が無い（出走表が空）ときは艇番だけ",
  buildResultSection(ja, { result: { ...finished, winningTechnique: null }, players: [] }),
  [
    "## 結果と払戻金",
    "- 着順: 1着 2号艇 / 2着 5号艇 / 3着 3号艇 / 4着 1号艇 / 5着 4号艇 / 6着 6号艇",
    "- 払戻金:",
    "  - 3連単: 2-5-3 ¥2,350 (4人気)",
    "  - 3連複: 2=3=5 ¥580 (2人気)",
    "  - 2連単: 2-5 ¥910 (3人気)",
    "  - 2連複: 2=5 ¥280 (1人気)",
    "  - 拡連複: 2=5 ¥200 (1人気)",
    "  - 拡連複: 2=3 ¥330 (3人気)",
    "  - 単勝: 2 ¥380",
    "  - 複勝: 2 ¥120",
    "  - 複勝: 5 ¥100",
  ].join("\n"),
);

// 2. 結果の無いコピーを作らない
for (const [name, result] of [
  ["確定前", { ...finished, finished: false }],
  ["中止", { ...finished, isCancelled: true }],
  ["結果なし", null],
  ["結果が未定義", undefined],
]) {
  same(`ja: ${name}は節が null`, buildResultSection(ja, { result, players }), null);
  same(`ja: ${name}は parts も null`, buildResultParts(ja, { result, players }), null);
}

// 3. en・ko・zh-TW の全文（通常の確定・集計あり）
const EN_SECTION = [
  "## Result and payouts",
  "- Finishing order: 1st Boat 2 鈴木 一郎 / 2nd Boat 5 田中 四郎 / 3rd Boat 3 佐藤 次郎 / 4th Boat 1 山田 太郎 / 5th Boat 4 高橋 三郎 / 6th Boat 6 伊藤 五郎",
  "- Winning move: Makuri (Outside sweep)",
  "- Payouts:",
  "  - Trifecta: 2-5-3 ¥2,350 (#4 favorite)",
  "  - Trio: 2=3=5 ¥580 (#2 favorite)",
  "  - Exacta: 2-5 ¥910 (#3 favorite)",
  "  - Quinella: 2=5 ¥280 (#1 favorite)",
  "  - Wide: 2=5 ¥200 (#1 favorite)",
  "  - Wide: 2=3 ¥330 (#3 favorite)",
  "  - Win: 2 ¥380",
  "  - Place: 2 ¥120",
  "  - Place: 5 ¥100",
].join("\n");
const EN_PROMPT = [
  "The above is boat race entry data, Ryujin Radar aggregates, and the race's result and payouts. Compare the factors with the result and lay out, based on the data, where the factors held and where they did not. Do not assert the cause of the result.",
  "",
  "* These are past results and do not guarantee any outcome. The same applies to the AI's answer.",
].join("\n");
const enParts = buildResultParts(tOf("en"), { result: finished, players });
same("en: 通常の確定の節", enParts?.section, EN_SECTION);
same("en: 集計ありの質問", enParts?.buildPrompt(true), EN_PROMPT);
const KO_SECTION = [
  "## 결과와 배당금",
  "- 착순: 1착 2번 보트 鈴木 一郎 / 2착 5번 보트 田中 四郎 / 3착 3번 보트 佐藤 次郎 / 4착 1번 보트 山田 太郎 / 5착 4번 보트 高橋 三郎 / 6착 6번 보트 伊藤 五郎",
  "- 결정 기술: 휘감기 (Makuri)",
  "- 배당금:",
  "  - 삼쌍승: 2-5-3 ¥2,350 (인기 4위)",
  "  - 삼복승: 2=3=5 ¥580 (인기 2위)",
  "  - 2연단: 2-5 ¥910 (인기 3위)",
  "  - 2연복: 2=5 ¥280 (인기 1위)",
  "  - 확연복: 2=5 ¥200 (인기 1위)",
  "  - 확연복: 2=3 ¥330 (인기 3위)",
  "  - 단승: 2 ¥380",
  "  - 복승: 2 ¥120",
  "  - 복승: 5 ¥100",
].join("\n");
const KO_PROMPT = [
  "위는 경정 출주표 데이터와 용신 레이더 집계, 그리고 해당 레이스의 결과와 배당금입니다. 근거와 결과를 비교해, 근거대로였던 점과 달랐던 점을 데이터에 따라 나열해 주세요. 결과의 원인은 단정하지 마세요.",
  "",
  "※과거 실적 값이며, 결과를 보장하지 않습니다. AI의 답변도 마찬가지입니다.",
].join("\n");
const koParts = buildResultParts(tOf("ko"), { result: finished, players });
same("ko: 通常の確定の節", koParts?.section, KO_SECTION);
same("ko: 集計ありの質問", koParts?.buildPrompt(true), KO_PROMPT);
const ZH_SECTION = [
  "## 結果與派彩",
  "- 名次: 第1名 2號艇 鈴木 一郎 / 第2名 5號艇 田中 四郎 / 第3名 3號艇 佐藤 次郎 / 第4名 1號艇 山田 太郎 / 第5名 4號艇 高橋 三郎 / 第6名 6號艇 伊藤 五郎",
  "- 致勝招式：外攻（Makuri）",
  "- 派彩:",
  "  - 3連單: 2-5-3 ¥2,350 (人氣第4名)",
  "  - 3連複: 2=3=5 ¥580 (人氣第2名)",
  "  - 2連單: 2-5 ¥910 (人氣第3名)",
  "  - 2連複: 2=5 ¥280 (人氣第1名)",
  "  - 拡連複: 2=5 ¥200 (人氣第1名)",
  "  - 拡連複: 2=3 ¥330 (人氣第3名)",
  "  - 單勝: 2 ¥380",
  "  - 複勝: 2 ¥120",
  "  - 複勝: 5 ¥100",
].join("\n");
const ZH_PROMPT = [
  "以上是賽艇的出賽表數據與龍神雷達的統計，以及該場比賽的結果與派彩。請對照因素與結果，依據數據列出符合因素的部分與不符的部分。請勿斷定結果的原因。",
  "",
  "※這是過去的實績數值，並不保證結果。AI 的回答也一樣。",
].join("\n");
const zhParts = buildResultParts(tOf("zh-TW"), { result: finished, players });
same("zh-TW: 通常の確定の節", zhParts?.section, ZH_SECTION);
same("zh-TW: 集計ありの質問", zhParts?.buildPrompt(true), ZH_PROMPT);

// 4. 帯に置く年齢の断り（この PR は帯を持たないが、b の帯が使う既存の訳が決まりの文のまま）
for (const [lang, expected] of [
  ["ja", "舟券の投票は、日本国内に住む20歳以上の方だけができます。"],
  ["en", "Only people aged 20 or over who live in Japan can bet on boat races."],
  ["ko", "경정 투표는 일본 국내에 거주하는 20세 이상만 할 수 있습니다."],
  ["zh-TW", "只有居住在日本國內、年滿20歲的人才能投注賽艇。"],
]) {
  same(`${lang}: 年齢の断りの訳`, lookup(LOCALES[lang], "home.aiIntro.ageNotice"), expected);
}

// 5. 訳の全ての値（4言語の全体）に、AI に予想・買い目・原因の断定を求める語や的中の保証の語が無い（結果つきのコピーの質問が、そう読める訳に変わらないように）
const BANNED_IN_TRANSLATIONS = ["予想してください", "買うべき", "何が効いた", "必ず的中", "絶対に当たる"];
const stringValues = (node) =>
  typeof node === "string" ? [node] : node && typeof node === "object" ? Object.values(node).flatMap(stringValues) : [];
for (const [lang, dict] of Object.entries(LOCALES)) {
  for (const value of stringValues(dict)) {
    const hit = BANNED_IN_TRANSLATIONS.find((word) => value.includes(word));
    same(`${lang}: 訳に禁じる語を入れない`, hit === undefined ? "なし" : `${hit} を含む: ${value.slice(0, 40)}`, "なし");
  }
}

if (failures.length > 0) {
  console.error(`結果つきのコピーの文が決まりと違う:\n${failures.map((f) => `  - ${f}`).join("\n")}`);
  process.exit(1);
}
console.log("OK: 結果つきのコピーの結果の節・質問の全文は、4言語とも直書きの期待と一致");
