#!/usr/bin/env node
/**
 * 日中の照合が、人の UA にボット向け HTML・壊れた本文入りの HTML が返れば落ち、ボットに人向けが返れば落ち、正しい外枠と本文入りの HTML は通すこと
 *
 * 本文入りの HTML は本番の関数と同じ組み立て（renderBodyHtml・injectRawBody・injectPageHead）で作った偽の応答。
 * 照合の配線（人の応答の判定の呼び出し・時計合わせ・描き替え待ち）も偽の fetch とページで確かめる。
 * 12/27 に本文入りの HTML を人にも返し始めて、照合が「unknown」で毎日落ちた（2026-12-29）。ネットワークに繋がない。
 */
import { readFileSync } from "node:fs";
import { classifyHtml, findMissing } from "../lib/botHtmlParity.js";
import {
  generatedAtMs,
  humanResponseProblem,
  isDirectRun,
} from "../lib/botHtmlParityResponse.js";
import { injectRawBody, renderBodyHtml } from "../../api/_lib/pageHtmlRender.js";
import { injectPageHead, topPageHead } from "../../src/pure/pageHead.js";
import {
  checkGooglebot,
  fetchBotHtml,
  parityOnePage,
} from "./verify-bot-html-parity.js";

const failures = [];
let checked = 0;
function check(label, actual, expected) {
  checked += 1;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${label}: 期待 ${JSON.stringify(expected)} / 実際 ${JSON.stringify(actual)}`);
  }
}

const shell = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const NOW = Date.parse("2026-12-28T03:00:00Z");
const disclaimer = JSON.parse(
  readFileSync(new URL("../../src/locales/ja/common.json", import.meta.url), "utf8"),
).home.disclaimer;
const model = {
  kind: "top",
  h1: "🏁 今日のレース 12/28(月)",
  sections: [],
  links: [{ href: "/today", text: "本日のデータ一覧" }],
  disclaimer,
};
const withHead = injectPageHead(shell, topPageHead({ title: "題", description: "説明" }));
const pageHtml = (patch = {}) =>
  injectRawBody(withHead, renderBodyHtml({ ...model, ...patch }));
const botHtml = "<html><body><main><h1>今日のレース</h1></main></body></html>";
const ok = (body, status = 200) => ({ status, body });
const rejected = (path, res) => humanResponseProblem(path, res, NOW) !== null;
// 会場ページの本文。canonical はそのページ
const venueHtml = (patch = {}) =>
  injectRawBody(
    injectPageHead(shell, { title: "題", description: "説明", canonical: "https://www.boat-ai.jp/venue/1", jsonLd: [] }),
    renderBodyHtml({ ...model, kind: "venue", h1: "🏁 桐生 本日のレース・AI予想", ...patch }),
  );
const racesOf = (id) => [{ heading: "今日のレース", items: [{ href: `/race/${id}`, text: "1R" }] }];

check("本文入りの HTML を見分ける", classifyHtml(pageHtml()), "page-html");
check("人: 本文入りの HTML は通る", humanResponseProblem("/", ok(pageHtml()), NOW), null);
check("人: 会場の本文は通る", humanResponseProblem("/venue/1", ok(venueHtml({ sections: racesOf("2026-12-28-01-01") })), NOW), null);
check("人: 別の会場の h1 は落ちる", rejected("/venue/1", ok(venueHtml({ h1: "🏁 戸田 本日のレース・AI予想" }))), true);
check("人: 別の会場のレースは落ちる", rejected("/venue/1", ok(venueHtml({ sections: racesOf("2026-12-28-02-01") }))), true);
check("人: 前日のレースは落ちる", rejected("/venue/1", ok(venueHtml({ sections: racesOf("2026-12-27-01-01") }))), true);
check("人: 前日の h1 のトップは落ちる", rejected("/", ok(pageHtml({ h1: "🏁 今日のレース 12/27(日)" }))), true);
check("人: 節も断りも無ければ落ちる", rejected("/", ok(pageHtml({ disclaimer: "" }))), true);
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

// ---- 配線 ----
const respond = (body, headers = {}) => new Response(body, { status: 200, headers });
const realFetch = globalThis.fetch;
const sent = new Date(Date.now() - 60_000).toUTCString();
const botRes = () => respond(botHtml, { date: sent, age: "60" });
const serve = (human) => {
  globalThis.fetch = async (url, { headers }) =>
    /bingbot/.test(headers["user-agent"]) ? botRes() : respond(human);
};

serve(botHtml);
const wired = [];
const fetched = await fetchBotHtml(["/"], wired);
await checkGooglebot(wired);
check("配線: 人と Googlebot にボット向けが返れば2件の失敗", wired.length, 2);
const at = Date.parse(sent) - 60_000;
check("配線: ボットの応答の date − age を持ち回る", fetched.get("/").at, at);
serve(shell);
const clean = [];
await fetchBotHtml(["/"], clean);
await checkGooglebot(clean);
check("配線: 外枠なら失敗なし", clean, []);

const calls = [];
const timeout = Object.assign(new Error("30000ms"), { name: "TimeoutError" });
// 人の画面がボットと同じ（1回目で揃う）偽のページ。gone=false は生の本文が消えない
const fakePage = ({ gone = true, text = "今日のレース" } = {}) => ({
  clock: { setFixedTime: async (t) => calls.push(["clock", t]) },
  goto: async () => calls.push(["goto"]),
  waitForSelector: async (selector, { state }) => {
    calls.push(["wait", selector, state]);
    if (!gone) throw timeout;
  },
  waitForTimeout: async () => {},
  evaluate: async () => ({ text, hrefs: [], head: { title: "", description: "", canonicals: [""] } }),
});
const same = [];
await parityOnePage(fakePage(), "/", fetched.get("/"), same);
check("配線: 時計を合わせてから開き、生の本文が消えるのを待つ", calls, [["clock", at], ["goto"], ["wait", "[data-raw-body]", "detached"]]);
check("配線: 同じなら失敗なし", same, []);
const stuck = [];
await parityOnePage(fakePage({ gone: false }), "/", fetched.get("/"), stuck);
check("配線: 描き替わらなければ失敗に数える", stuck.length, 1);
// 取り直しの get() の時間切れは、描き替えの失敗にせず投げる
globalThis.fetch = async () => { throw timeout; };
const realNow = Date.now;
let tick = 0;
Date.now = () => realNow() + (tick += 60_000); // 揃うのを待つ30秒を飛ばす
const thrown = await parityOnePage(fakePage({ text: "" }), "/", fetched.get("/"), []).then(() => null, (e) => e.name);
Date.now = realNow;
globalThis.fetch = realFetch;
check("配線: 取り直しの時間切れはそのまま投げる", thrown, "TimeoutError");

// ---- 直に起動したかの判定（false だと照合が何もせず終了コード 0 になる） ----
const links = { "/link/a.js": "/real/a.js", "/real/a.js": "/real/a.js", "/real/b.js": "/real/b.js" };
const realpath = (p) => {
  if (!links[p]) throw new Error("ENOENT");
  return links[p];
};
const direct = (argv1) => isDirectRun(argv1, "file:///real/a.js", realpath);
check("起動: そのファイルなら走る", direct("/real/a.js"), true);
check("起動: symlink を通っても走る", direct("/link/a.js"), true);
check("起動: ほかのファイルからの import では走らない", direct("/real/b.js"), false);
check("起動: 実体が引けなければ走る", direct("/missing.js"), true);
check("起動: argv が無ければ走る", direct(undefined), true);

if (failures.length > 0) {
  console.error(`❌ verify-bot-html-parity-response: ${failures.length}件の失敗（${checked}件中）`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`✅ verify-bot-html-parity-response: ${checked}件すべて通過`);
