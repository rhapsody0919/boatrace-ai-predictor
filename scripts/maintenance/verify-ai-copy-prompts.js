#!/usr/bin/env node
/**
 * 「AI用にコピー」の質問の型は相談の型4つで、買い目の相談は選んだ券種・形・点数・狙いで買い目を求め、全部の型の末尾に「結果を保証しない」の断りが付くことを守る。
 *
 * src/utils/aiCopyPrompts.js と実際の locale（ja / en / ko / zh-TW）で次を確かめる（G1 の AI用にコピー 2/5）。DB 接続は不要。
 *   - 型は 軸の相談・買い目の相談・展開の相談・データだけ の4つで、どのレースでも同じ（イン崩れ狙いは出ない）
 *   - 質問の文は書き出し（龍神レーダーの集計あり／出走表データだけ）＋依頼＋末尾の断り。{{}} やキーがそのまま出ない
 *   - 旧い型（単勝・3連単・3連複・イン崩れ狙い）の鍵と、「予想して」の質問の例が locale に無い
 *   - 買い目の相談の文は選んだ券種・点数・形・狙いを入れ、単勝では形を入れない。知らない値は既定（3連単・おまかせ・8点・指定なし）に倒す
 *     （11/27 の「予想を出さない」で置いた「予算・点数・金額の欄を置かない」は、12/6 の取り消しと 12/8 のオーナーの承認で外した）
 *   - 質問の文に「競艇」・予想させる語・的中や収益を示唆する語が無い（ja）
 */
import { createRequire } from "node:module";
import {
  AI_COPY_BETS,
  AI_COPY_BETS_DEFAULT,
  AI_COPY_PROMPT_TYPES,
  aiCopyFollowUpKeys,
  getAiCopyPromptLabel,
  getAiCopyPromptOptions,
  getAiCopyPromptText,
  normalizeAiCopyBets,
} from "../../src/utils/aiCopyPrompts.js";

// 訳の JSON は require で読む（src の本文を fs で読まない。見るのは import した関数の振る舞いだけ）
const require = createRequire(import.meta.url);
const loadLocale = (lang) => require(`../../src/locales/${lang}/common.json`);
const LANGS = ["ja", "en", "ko", "zh-TW"];
const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
};

const lookup = (dict, key) =>
  key
    .split(".")
    .reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), dict);
/** i18next の t の、この文面で使う範囲だけを再現する（{{}} の差し込み） */
const makeT = (dict) => (key, params = {}) => {
  const found = lookup(dict, key);
  if (typeof found !== "string") return key;
  return found.replace(/\{\{(\w+)\}\}/g, (_, n) =>
    params[n] === undefined ? `{{${n}}}` : String(params[n]),
  );
};

const EXPECTED = ["axis", "bets", "turn", "dataOnly"];
const REMOVED_KEYS = [
  "promptSelectorWin",
  "promptSelectorTrifecta",
  "promptSelectorTrio",
  "promptSelectorVolatilityTrifecta",
  "promptWin",
  "promptTrifecta",
  "promptTrio",
  "promptVolatilityTrifecta",
  "promptInCautionTrifecta",
  "promptTurnInCaution",
  "followUp1InCaution",
  // 新しい鍵（promptFlow・promptData・promptSelectorFlow・followUp1Material）へ替えた旧い鍵
  "promptTurn",
  "promptDataOnly",
  "promptSelectorTurn",
  "followUp1",
];
// AI に予想・推奨・当てることを求める語（ja）
const PREDICT = /予想|当て|狙うべき|提案|おすすめ|推奨|的中|当た|勝てる|儲|稼|狙い目|競艇/;

for (const lang of LANGS) {
  const dict = loadLocale(lang);
  const t = makeT(dict);
  const ai = dict.aiCopy;

  const options = getAiCopyPromptOptions(t);
  check(
    `[${lang}] 型は相談の型4つで、この順`,
    JSON.stringify(options.map((o) => o.type)) === JSON.stringify(EXPECTED),
    options.map((o) => o.type).join(","),
  );
  check(
    `[${lang}] 型の表示名が全部あり、重ならない`,
    options.every((o) => o.label && !o.label.startsWith("aiCopy.")) &&
      new Set(options.map((o) => o.label)).size === 4,
    options.map((o) => o.label).join(" / "),
  );
  check(
    `[${lang}] 型の定義と選択肢が同じ`,
    JSON.stringify(Object.values(AI_COPY_PROMPT_TYPES)) ===
      JSON.stringify(EXPECTED),
  );

  const leadFull = t("aiCopy.promptLead");
  const leadTable = t("aiCopy.promptLeadTable");
  for (const type of EXPECTED) {
    const full = getAiCopyPromptText(t, type);
    const table = getAiCopyPromptText(t, type, { research: false });
    check(`[${lang}/${type}] 書き出しは龍神レーダーの集計あり`, full.startsWith(leadFull));
    check(
      `[${lang}/${type}] 出走表データだけの範囲では書き出しから集計を外す`,
      table.startsWith(leadTable) && !table.includes(leadFull),
    );
    check(
      `[${lang}/${type}] 末尾は結果を保証しない断り`,
      full.endsWith(ai.promptDisclaimer) && table.endsWith(ai.promptDisclaimer),
    );
    check(
      `[${lang}/${type}] 差し込みの残りやキーがそのまま出ていない`,
      !/\{\{|aiCopy\./.test(full + table),
    );
  }

  const BETS = AI_COPY_PROMPT_TYPES.BETS;
  const betsText = (bets, research = true) => getAiCopyPromptText(t, BETS, { bets, research });
  const shapeText = (shape) => ai[`betsShapeText${shape[0].toUpperCase()}${shape.slice(1)}`];
  const ticketLabel = (ticket) => ai[`betsTicket${ticket[0].toUpperCase()}${ticket.slice(1)}`];
  check(
    `[${lang}] 買い目の相談は、選びが無ければ既定（3連単・おまかせ・8点・指定なし）`,
    betsText(null) === betsText(AI_COPY_BETS_DEFAULT) &&
      betsText(null).includes(ticketLabel("trifecta")) &&
      betsText(null).includes("8") &&
      betsText(null).includes(shapeText("auto")),
    betsText(null),
  );
  check(
    `[${lang}] 16点を選ぶと文が「点数は16点以内です」になり、点数の選びに16がある`,
    AI_COPY_BETS.points.includes(16) &&
      (lang !== "ja" || betsText({ ticket: "trifecta", shape: "auto", points: 16, aim: "any" }).includes("点数は16点以内です")),
    betsText({ ticket: "trifecta", shape: "auto", points: 16, aim: "any" }),
  );
  check(
    `[${lang}] 16点のまま組の数が届かない券種（2連複・単勝）へ替えると12点に寄る。届く券種は16のまま`,
    ["quinella", "win"].every((ticket) => normalizeAiCopyBets({ ticket, points: 16 }).points === 12) &&
      ["trifecta", "trio", "exacta"].every((ticket) => normalizeAiCopyBets({ ticket, points: 16 }).points === 16),
  );
  check(
    `[${lang}] 知らない選びは既定に倒す`,
    betsText({ ticket: "wide", shape: "x", points: 99, aim: "y" }) === betsText(AI_COPY_BETS_DEFAULT),
  );
  for (const ticket of AI_COPY_BETS.tickets)
    for (const shape of AI_COPY_BETS.shapes)
      for (const points of AI_COPY_BETS.points)
        for (const aim of AI_COPY_BETS.aims) {
          if (normalizeAiCopyBets({ ticket, points }).points !== points) continue; // 券種に対して寄せられる点数は別の検査で見る
          const text = betsText({ ticket, shape, points, aim });
          const tag = `[${lang}/bets ${ticket}・${shape}・${points}・${aim}]`;
          check(`${tag} 券種と点数が入る`, text.includes(ticketLabel(ticket)) && text.includes(String(points)), text);
          check(
            `${tag} 形は単勝では入れず、ほかは選んだ形が入る`,
            ticket === "win"
              ? AI_COPY_BETS.shapes.every((s) => !text.includes(shapeText(s)))
              : text.includes(shapeText(shape)),
            text,
          );
          check(
            `${tag} 狙いは指定なしなら入れず、ほかは入る`,
            aim === "any"
              ? ["safe", "longshot"].every((a) => !text.includes(ai[`betsAimText${a === "safe" ? "Safe" : "Longshot"}`]))
              : text.includes(ai[`betsAimText${aim === "safe" ? "Safe" : "Longshot"}`]),
            text,
          );
          check(`${tag} 差し込みの残りやキーが出ない`, !/\{\{|aiCopy\./.test(text + betsText({ ticket, shape, points, aim }, false)));
        }
  for (const key of [
    ...AI_COPY_BETS.tickets.map((x) => `betsTicket${x[0].toUpperCase()}${x.slice(1)}`),
    ...AI_COPY_BETS.shapes.map((x) => `betsShape${x[0].toUpperCase()}${x.slice(1)}`),
    "betsAimAny", "betsAimSafe", "betsAimLongshot",
    "betsHeadingTicket", "betsHeadingShape", "betsHeadingPoints", "betsHeadingAim", "betsPoints",
  ])
    check(`[${lang}] 買い目の選びの札 ${key} がある`, typeof ai[key] === "string" && ai[key].length > 0);
  check(
    `[${lang}] 知らない型は軸の相談に倒す`,
    getAiCopyPromptText(t, "win") === getAiCopyPromptText(t, "axis") &&
      getAiCopyPromptLabel(t, "volatilityTrifecta") ===
        getAiCopyPromptLabel(t, "axis"),
  );

  check(
    `[${lang}] 旧い型の鍵が locale に残っていない`,
    REMOVED_KEYS.every((k) => !(k in ai)),
    REMOVED_KEYS.filter((k) => k in ai).join(","),
  );
  check(
    `[${lang}] 質問の例は3つで、全部ある`,
    aiCopyFollowUpKeys().length === 3 &&
      aiCopyFollowUpKeys().every((k) => typeof lookup(dict, k) === "string"),
  );
}

// ja: 予想させる語・的中や収益を示唆する語・「競艇」が、質問の文と型の名・質問の例に無い
{
  const dict = loadLocale("ja");
  const t = makeT(dict);
  const texts = [
    ...EXPECTED.flatMap((type) => [
      getAiCopyPromptText(t, type),
      getAiCopyPromptText(t, type, { research: false }),
      getAiCopyPromptLabel(t, type),
    ]),
    ...aiCopyFollowUpKeys().map((k) => t(k)),
  ];
  const bad = texts.filter((s) => PREDICT.test(s));
  check("[ja] 質問の文・型の名・質問の例に予想や的中を求める語が無い", bad.length === 0, bad.join(" / "));
  check(
    "[ja] 「予想して」の質問の例が無い",
    aiCopyFollowUpKeys().every((k) => !/予想して/.test(t(k))),
  );
}

if (failures.length > 0) {
  console.error(`❌ verify-ai-copy-prompts: ${failures.length}件失敗`);
  failures.forEach((f) => console.error(`  - ${f}`));
  process.exit(1);
}
console.log(`✅ verify-ai-copy-prompts: ${LANGS.length}言語で質問の型と文面の検証に合格`);
