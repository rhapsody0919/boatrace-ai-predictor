#!/usr/bin/env node
/**
 * 日中の照合が、人の UA にボット向け HTML・壊れた本文入りの HTML が返れば落ち、ボットに人向けが返れば落ち、正しい外枠と本文入りの HTML は通すこと
 *
 * 本文入りの HTML は本番の関数と同じ組み立て（renderBodyHtml・injectRawBody・injectPageHead）で作った偽の応答。
 * 12/27 に本文入りの HTML を人にも返し始めて、照合が「unknown」で毎日落ちた（2026-12-29）。ネットワークに繋がない。
 */
import { readFileSync } from "node:fs";
import { classifyHtml, findMissing } from "../lib/botHtmlParity.js";
import {
  generatedAtMs,
  humanResponseProblem,
} from "../lib/botHtmlParityResponse.js";
import { injectRawBody, renderBodyHtml } from "../../api/_lib/pageHtmlRender.js";
import { injectPageHead, topPageHead } from "../../src/pure/pageHead.js";

const failures = [];
let checked = 0;
function check(label, actual, expected) {
  checked += 1;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${label}: 期待 ${JSON.stringify(expected)} / 実際 ${JSON.stringify(actual)}`);
  }
}

const shell = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const model = {
  kind: "top",
  h1: "🏁 今日のレース",
  sections: [],
  links: [{ href: "/today", text: "本日のデータ一覧" }],
  disclaimer: "結果を保証しません",
};
const withHead = injectPageHead(shell, topPageHead({ title: "題", description: "説明" }));
const pageHtml = (patch = {}) =>
  injectRawBody(withHead, renderBodyHtml({ ...model, ...patch }));
const botHtml = "<html><body><main><h1>今日のレース</h1></main></body></html>";
const ok = (body, status = 200) => ({ status, body });
const rejected = (path, res) => humanResponseProblem(path, res) !== null;

check("本文入りの HTML を見分ける", classifyHtml(pageHtml()), "page-html");
check("人: 本文入りの HTML は通る", humanResponseProblem("/", ok(pageHtml())), null);
check("人: SPA の外枠は通る", humanResponseProblem("/", ok(shell)), null);
check("人: 対象外のページの外枠は通る", humanResponseProblem("/en/", ok(shell)), null);
check("人: ボット向け HTML は落ちる", rejected("/", ok(botHtml)), true);
check("人: エラーの画面は落ちる", rejected("/", ok("<h1>500</h1>")), true);
check("人: 200 でなければ落ちる", rejected("/", ok(shell, 503)), true);
check("人: 対象外のページの本文は落ちる", rejected("/en/", ok(pageHtml())), true);
check("人: 別の種類の本文は落ちる", rejected("/today", ok(pageHtml())), true);
check("人: h1 が空なら落ちる", rejected("/", ok(pageHtml({ h1: "" }))), true);
check("人: リンクが無ければ落ちる", rejected("/", ok(pageHtml({ links: [] }))), true);
check("人: 別のページの canonical は落ちる",
  rejected("/", ok(pageHtml().replace('rel="canonical" href="https://www.boat-ai.jp/"', 'rel="canonical" href="https://www.boat-ai.jp/today"'))), true);
for (const [name, body] of [["外枠", shell], ["本文入り", pageHtml()]]) {
  check(`人: ${name}に起動の script が無ければ落ちる`,
    rejected("/", ok(body.replace(/<script type="module"[^>]*><\/script>/g, ""))), true);
  // ボットの側の判定は classifyHtml が "bot" であること
  check(`ボット: ${name}が返れば "bot" でない（照合は落ちる）`, classifyHtml(body) === "bot", false);
}

// ---- 件数の札の「うち確定」 ----
const head = { title: "", description: "", canonical: "", canonicals: [""] };
const missing = (human) =>
  findMissing({ texts: ["上位25件 / 27件"], hrefs: [], head }, { text: human, hrefs: [], head }, "https://www.boat-ai.jp").length;
check("人の札の間の「うち確定」は通る", missing("上位25件（うち確定12件） / 27件"), 0);
check("全体の件数が違えば落ちる", missing("上位25件（うち確定12件） / 28件"), 1);

// ---- 時刻をそろえる ----
const now = Date.parse("2026-12-28T10:42:00Z");
const headers = (h) => ({ get: (k) => h[k] ?? null });
const date = "Mon, 28 Dec 2026 10:41:00 GMT";
check("date から age を引く", generatedAtMs(headers({ date, age: "120" }), now), now - 180_000);
check("10分より古い物には合わせない", generatedAtMs(headers({ date, age: "3600" }), now), now);
check("date が無ければ今", generatedAtMs(headers({}), now), now);

if (failures.length > 0) {
  console.error(`❌ verify-bot-html-parity-response: ${failures.length}件の失敗（${checked}件中）`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`✅ verify-bot-html-parity-response: ${checked}件すべて通過`);
