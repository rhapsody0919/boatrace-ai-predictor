#!/usr/bin/env node
/**
 * 日中の照合（ADR 0089「監視」）。本番のボット向け HTML が、人の画面の部分集合になっているかを確かめる。
 *
 * 見るもの（失敗なら終了コード 1）:
 * 1. 部分集合の照合: / と、開催中の会場2つの /venue/{code}（と、振り分けていれば言語版の /{lang}/・/{lang}/venue/{先頭の会場}・
 *    /today・本日の先頭の会場の最初のレース /race/{id}、BOA-848 第2段）について、bingbot の UA で取った HTML の
 *    本文の文字列（見出し・会場名・節の名前・グレード・レース番号・締切時刻・最終更新）・リンク先・
 *    head（title・description・canonical・hreflang・JSON-LD）が、Playwright で人として描いたページにすべてあること
 *    （hreflang は hreflang と href の組、JSON-LD は JSON として読んだ値で比べる。人の側は document 全体を見る）
 * 2. 取り違え: bingbot で取った直後に人の UA で同じ URL を取り、SPA の外枠か、/・/today・/venue/N なら本文入りの HTML
 *    （中身の条件は scripts/lib/botHtmlParityResponse.js）が返ること（ボット向けが返ったら重大）
 * 3. Googlebot: Googlebot の UA で / を取ると、人と同じ条件を満たすこと
 * 4. スナップショット生成: /ai-snapshots/status.json が ok であること（ブログ等の生成の失敗はビルドを止めないので、ここで見つける。SEO 再点検 F5）
 *
 * 記録だけ（失敗にしない）:
 * 5. TTFB: 人の UA で /・/venue/{会場}・/en/・/race/{本日のレース}・/about（middleware を通らない比較用）を交互に10巡し、中央値を出す
 *
 * 照合の関数は scripts/lib/botHtmlParity.js（検証は verify-bot-html-parity-logic.js、tier ci）。
 * 監視自体が途中で止まった（本番に繋がらない・ブラウザが起動しない等）は終了コード 2。
 * 本番へのリクエストは、ページの HTML で 40 前後。言語版を配線した後は 60 前後（Playwright の描画が読むアセット・API は別）。
 * 言語版を照合するかは、このリポジトリの振り分け（resolveSnapshotPath）で決める。ワークフローは master を checkout するので、
 * 本番に出ている振り分けと同じになる
 *
 * 使い方:
 *   node scripts/maintenance/verify-bot-html-parity.js
 *   BOT_PARITY_ORIGIN=https://xxx.vercel.app node scripts/maintenance/verify-bot-html-parity.js   # Preview に向ける
 *   node scripts/maintenance/verify-bot-html-parity.js --save-fixtures scripts/lib/__fixtures__/bot-html-parity
 *     # 照合に使った HTML と人の DOM を保存する（ロジックのテストのフィクスチャを取り直すとき）
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import {
  classifyHtml,
  evaluateSnapshotStatus,
  extractBotItems,
  findMissing,
  median,
  parityPaths,
  pickOpenVenues,
} from "../lib/botHtmlParity.js";
import {
  generatedAtMs,
  humanResponseProblem,
} from "../lib/botHtmlParityResponse.js";
import { racerSnapshotProblems } from "../lib/snapshotStatus.js";
import { internalApiHeaders } from "../../api/_lib/internalApiHeaders.js";
import { resolveSnapshotPath } from "../../src/config/aiCrawlerBots.js";
import {
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGES,
} from "../../src/config/languages.js";

// 言語版の候補（ja 以外の対応言語）。振り分けているかは resolveSnapshotPath で見る
const PREFIXED_LANGS = SUPPORTED_LANGUAGES.map(({ code }) => code).filter(
  (code) => code !== DEFAULT_LANGUAGE,
);

const ORIGIN = (
  process.env.BOT_PARITY_ORIGIN || "https://www.boat-ai.jp"
).replace(/\/$/, "");
const VENUE_COUNT = 2;
const TTFB_ROUNDS = 10;
const RENDER_TIMEOUT_MS = 30_000;
const FETCH_TIMEOUT_MS = 15_000;

const UA = {
  bingbot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36",
  googlebot:
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  human:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36",
};

const saveDirIndex = process.argv.indexOf("--save-fixtures");
const saveDir = saveDirIndex >= 0 ? process.argv[saveDirIndex + 1] : null;
if (saveDirIndex >= 0 && !saveDir) {
  console.error("--save-fixtures には保存先のディレクトリを付ける");
  process.exit(2);
}

const fixtureName = (p) =>
  p === "/"
    ? "top"
    : p.replace(/^\//, "").replace(/\/$/, "").replaceAll("/", "-");
function save(file, content) {
  if (!saveDir) return;
  mkdirSync(saveDir, { recursive: true });
  writeFileSync(path.join(saveDir, file), content);
}

async function get(pathname, ua) {
  const res = await fetch(`${ORIGIN}${pathname}`, {
    // /api には合言葉（BOA-1110 段階1。GHA の bot-html-parity.yml が prod-jobs の INTERNAL_API_KEY を渡す）。
    // ページの HTML には付けない（ボット・人の UA で取る照合の条件を変えない）
    headers: pathname.startsWith("/api/")
      ? { "user-agent": ua, ...internalApiHeaders("bot-html-parity") }
      : { "user-agent": ua },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  return { status: res.status, headers: res.headers, body: await res.text() };
}

/** ヘッダーが届くまでの時間（ms）。本文は読み切ってから次へ進む */
async function ttfb(pathname) {
  const t0 = performance.now();
  const res = await fetch(`${ORIGIN}${pathname}`, {
    headers: { "user-agent": UA.human },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const ms = performance.now() - t0;
  await res.arrayBuffer();
  return ms;
}

/**
 * 人の画面を描いて、本文・リンク・head を取る
 *
 * 本文は innerText（見えている文字）に、閉じた <details> の中身（textContent）を足す。トップのよくある質問
 * （HomeAiIntro）は答えを閉じた <details> に入れており、答えは DOM にあって開けば見えるが、innerText には
 * 入らない。ボット向けは開いた形で答えを出すので、足さないと答えが「人に無い」と出る。
 * body 全体を textContent にしないのは、<script>（JSON-LD に FAQ の文言がある）や非表示の要素の文字まで
 * 人の側に入り、照合が甘くなるため
 */
async function humanSnapshot(page) {
  return page.evaluate(() => ({
    text: [
      document.body?.innerText ?? "",
      ...[...document.querySelectorAll("details:not([open])")].map(
        (d) => d.textContent ?? "",
      ),
    ].join("\n"),
    hrefs: [...document.querySelectorAll("a[href]")].map((a) =>
      a.getAttribute("href"),
    ),
    head: {
      title: document.title,
      description:
        document
          .querySelector('meta[name="description"]')
          ?.getAttribute("content") ?? "",
      canonicals: [...document.querySelectorAll('link[rel="canonical"]')].map(
        (l) => l.getAttribute("href"),
      ),
      alternates: [
        ...document.querySelectorAll('link[rel="alternate"][hreflang]'),
      ].map((l) => ({
        hreflang: l.getAttribute("hreflang") ?? "",
        href: l.getAttribute("href") ?? "",
      })),
      jsonLd: [
        ...document.querySelectorAll('script[type="application/ld+json"]'),
      ].map((s) => s.textContent ?? ""),
    },
  }));
}

/** 描画を待ちながら、ボット側の文字列が全部そろうまで（最大 timeoutMs）見る */
async function waitForParity(page, bot, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let snapshot;
  let missing;
  for (;;) {
    snapshot = await humanSnapshot(page);
    missing = findMissing(bot, snapshot, ORIGIN);
    if (missing.length === 0 || Date.now() >= deadline) break;
    await page.waitForTimeout(1000);
  }
  return { snapshot, missing };
}

/** 開催中の会場を選び、照合するページを決める（notes へ注記を足す） */
async function selectPaths(notes) {
  const today = await get("/api/races/today", UA.human);
  if (today.status !== 200) {
    throw new Error(`/api/races/today が HTTP ${today.status}`);
  }
  const venues = pickOpenVenues(JSON.parse(today.body), VENUE_COUNT);
  if (venues.length === 0) {
    notes.push("本日は開催中の会場が無いため、/ だけを照合する");
  }
  const { checked: paths, skipped } = parityPaths(
    venues.map((v) => v.code),
    {
      langs: PREFIXED_LANGS,
      // 本日の先頭の会場の最初のレース（レース詳細のボット向け HTML、BOA-848 第2段。振り分けているときだけ）
      extraPaths: venues.length > 0 ? [venues[0].firstRacePath] : [],
      isRouted: (p) =>
        resolveSnapshotPath(p, UA.bingbot)?.startsWith("/api/bot-page/") ??
        false,
    },
  );
  if (skipped.length > 0) {
    notes.push(
      `ボット向け HTML へ振り分けていないので照合しない: ${skipped.join(" ")}`,
    );
  }
  console.log(
    `照合するページ: ${paths.join(" ")}${venues.length ? `（${venues.map((v) => v.name).join("・")}）` : ""}`,
  );
  return { venues, paths };
}

/** 取り違え（ボットの直後に人）と、ボット向け HTML の取得 */
export async function fetchBotHtml(paths, failures) {
  const botHtml = new Map();
  for (const p of paths) {
    const bot = await get(p, UA.bingbot);
    const at = generatedAtMs(bot.headers, Date.now());
    const human = await get(p, UA.human);
    save(`${fixtureName(p)}.bot.html`, bot.body);
    if (p === "/") save("top.human-ua.html", human.body);
    const botKind = classifyHtml(bot.body);
    const humanKind = classifyHtml(human.body);
    console.log(
      `[取り違え] ${p}: bingbot → HTTP ${bot.status} ${botKind} / 直後の人 → HTTP ${human.status} ${humanKind}`,
    );
    const problem = humanResponseProblem(p, human);
    if (problem) {
      failures.push(`[重大・取り違え] 人の UA の ${p}: ${problem}`);
    }
    if (bot.status === 200 && botKind === "bot") {
      botHtml.set(p, { html: bot.body, at });
    } else {
      failures.push(
        `[配信] bingbot の ${p} にボット向け HTML が返らない（${botKind}、HTTP ${bot.status}）`,
      );
    }
  }
  return botHtml;
}

export async function checkGooglebot(failures) {
  const gb = await get("/", UA.googlebot);
  const gbKind = classifyHtml(gb.body);
  console.log(`[Googlebot] /: HTTP ${gb.status} ${gbKind}`);
  const problem = humanResponseProblem("/", gb);
  if (problem) failures.push(`[Googlebot] /: ${problem}`);
}

/** スナップショット生成の結果（status.json） */
async function checkSnapshotStatus(failures, notes) {
  const st = await get("/ai-snapshots/status.json", UA.human);
  const stResult = evaluateSnapshotStatus(st.status, st.body);
  console.log(`[スナップショット] ${stResult.message}`);
  if (stResult.level === "fail")
    failures.push(`[スナップショット] ${stResult.message}`);
  if (stResult.level === "note") notes.push(stResult.message);
  // 選手ページ（ADR 0032 追記）: 写す道が古いまま続く・途中で止まるのを落とす（線は1日）
  if (st.status === 200) {
    let parsed = null;
    try {
      parsed = JSON.parse(st.body);
    } catch {
      // 形の違いは上の evaluateSnapshotStatus が落とす
    }
    const racer = racerSnapshotProblems(parsed, Date.now());
    if (racer.summary) console.log(`[スナップショット] ${racer.summary}`);
    for (const p of racer.problems) failures.push(`[選手ページ] ${p}`);
  }
}

/**
 * 時計をボット向け HTML が作られた時刻にそろえて人の画面を開く。本文入りの HTML のときは、アプリが描き替えるまで待つ
 * （生の本文を人の画面として照合しない。描き替わらなければ起動の失敗）
 */
async function openHumanPage(page, p, at, failures) {
  await page.clock.setFixedTime(at);
  try {
    await page.goto(`${ORIGIN}${p}`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[data-raw-body]", {
      state: "detached",
      timeout: RENDER_TIMEOUT_MS,
    });
  } catch (error) {
    if (error.name !== "TimeoutError") throw error;
    failures.push(`[照合] ${p}: 人の画面が開けない・描き替わらない（${error.message.split("\n")[0]}）`);
    return false;
  }
  return true;
}

/** 1ページ分の部分集合の照合（人の画面を開いて、ボット向け HTML の中身が揃うまで待つ） */
export async function parityOnePage(page, p, { html, at }, failures) {
  let bot = extractBotItems(html);
  if (!(await openHumanPage(page, p, at, failures))) return;
  let { snapshot, missing } = await waitForParity(page, bot, RENDER_TIMEOUT_MS);
  if (missing.length > 0) {
    // 材料の更新（5分ごと）をボットと人で別の時点で読んだだけかもしれないので、1回だけ両方を取り直す
    const again = await get(p, UA.bingbot);
    if (again.status === 200 && classifyHtml(again.body) === "bot") {
      bot = extractBotItems(again.body);
      const againAt = generatedAtMs(again.headers, Date.now());
      if (!(await openHumanPage(page, p, againAt, failures))) return;
      ({ snapshot, missing } = await waitForParity(
        page,
        bot,
        RENDER_TIMEOUT_MS,
      ));
    }
  }
  save(
    `${fixtureName(p)}.human-dom.json`,
    `${JSON.stringify(snapshot, null, 2)}\n`,
  );
  const total =
    bot.texts.length +
    bot.hrefs.length +
    3 +
    bot.head.alternates.length +
    bot.head.jsonLd.length;
  console.log(
    `[照合] ${p}: ${total - missing.length}/${total} 件が人の画面にある（本文 ${bot.texts.length}・リンク ${bot.hrefs.length}・head 3・hreflang ${bot.head.alternates.length}・JSON-LD ${bot.head.jsonLd.length}）`,
  );
  if (missing.length > 0) {
    failures.push(
      `[照合] ${p}: 人の画面に無いもの ${missing.length} 件\n${missing
        .map((m) => `  - ${m.kind}: ${m.value}`)
        .join("\n")}`,
    );
  }
}

/** 部分集合の照合 */
async function checkSubsetParity(paths, botHtml, failures) {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      userAgent: UA.human,
      viewport: { width: 1280, height: 900 },
      locale: "ja-JP",
      timezoneId: "Asia/Tokyo",
    });
    const page = await context.newPage();
    for (const p of paths) {
      const fetched = botHtml.get(p);
      if (!fetched) continue;
      await parityOnePage(page, p, fetched, failures);
    }
  } finally {
    await browser.close();
  }
}

/** TTFB（記録だけ） */
async function reportTtfb(venues) {
  // /en/ と /race/{本日} は、言語版・レース詳細の配線（BOA-848 第2段）の前後で middleware を通るかが変わるので、
  // 比べられるよう毎日残す。middleware を通らない比較用は /about（レース詳細の配線後は /race も middleware を通る）
  const ttfbPaths = [
    "/",
    venues.length ? `/venue/${venues[0].code}` : "/venue/1",
    "/en/",
    ...(venues.length ? [venues[0].firstRacePath] : []),
    "/about",
  ];
  const samples = Object.fromEntries(ttfbPaths.map((p) => [p, []]));
  for (let i = 0; i < TTFB_ROUNDS; i += 1) {
    for (const p of ttfbPaths) samples[p].push(await ttfb(p));
  }
  console.log(
    `[TTFB] 人の UA・${TTFB_ROUNDS}巡の中央値（記録だけ、失敗にしない）`,
  );
  for (const p of ttfbPaths) {
    const note = p === "/about" ? "（middleware を通らない比較用）" : "";
    console.log(`  ${p}: ${median(samples[p]).toFixed(0)}ms${note}`);
  }
}

async function main() {
  const failures = [];
  const notes = [];
  console.log(`照合先: ${ORIGIN}`);

  const { venues, paths } = await selectPaths(notes);
  const botHtml = await fetchBotHtml(paths, failures);
  await checkGooglebot(failures);
  await checkSnapshotStatus(failures, notes);
  await checkSubsetParity(paths, botHtml, failures);
  await reportTtfb(venues);

  for (const n of notes) console.log(`[注記] ${n}`);
  if (failures.length > 0) {
    console.log(`\n失敗 ${failures.length} 件:`);
    for (const f of failures) console.log(f);
    process.exit(1);
  }
  console.log("\n合格: 照合・取り違え・Googlebot とも問題なし");
}

// 試験（verify-bot-html-parity-response.js）は関数だけを読み込むので、直に起動したときだけ本番を照合する
if (path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`照合の途中で止まった: ${e?.stack ?? e}`);
    process.exit(2);
  });
}
