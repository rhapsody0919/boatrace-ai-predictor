/**
 * ボット向け HTML（ADR 0089）と人の画面の照合に使う純粋な関数。
 *
 * - 本番に向けて動かすのは scripts/maintenance/verify-bot-html-parity.js（tier manual、日中の照合のワークフロー）
 * - 関数そのものの検証は scripts/maintenance/verify-bot-html-parity-logic.js（tier ci、フィクスチャだけで動く）
 *
 * 照合は「ボット側の文字列が人の側にあるか」の一方向だけを見る。人の画面には時刻で変わるもの
 * （カウントダウン・受付中など）や、ボットに出さない表（選手・オッズ）があるので、逆向きは見ない。
 */
import * as cheerio from "cheerio";
import { failedSnapshotGroups } from "./snapshotStatus.js";

/**
 * 本文の比較では空白（改行・タブ・全角でない空白）を全部除く。人の DOM は要素の境目に改行が入るため。
 * 英字の大文字・小文字も区別しない。人の innerText は CSS の text-transform を反映する
 * （会場ページの締切のラベル .info-item .label は uppercase。en で「Betting deadline」が「BETTING DEADLINE」になる、
 * 言語版の Preview の照合で分かった）
 */
export const normalizeText = (s) =>
  String(s ?? "")
    .replace(/\s+/g, "")
    .toLowerCase();

/**
 * ボット向け HTML から、照合する文字列を取り出す
 *
 * @param {string} html
 * @returns {{texts: string[], hrefs: string[], head: {title: string, description: string, canonical: string,
 *   alternates: {hreflang: string, href: string}[], jsonLd: string[]}}}
 *   texts: <main> の中のテキストノード（見出し・会場名・節の名前・グレード・レース番号・締切時刻・最終更新など）を重複なしで
 *   hrefs: <main> の中の <a href>
 *   head.alternates: <link rel="alternate" hreflang>、head.jsonLd: <script type="application/ld+json"> の中身（文字列のまま）
 */
export function extractBotItems(html) {
  const $ = cheerio.load(html);
  const texts = new Set();
  $("main")
    .find("*")
    .addBack()
    .contents()
    .each((_, node) => {
      if (node.type !== "text") return;
      const t = String(node.data ?? "").trim();
      if (t) texts.add(t);
    });
  const hrefs = new Set();
  $("main a[href]").each((_, a) => {
    hrefs.add($(a).attr("href"));
  });
  return {
    texts: [...texts],
    hrefs: [...hrefs],
    head: {
      title: $("head > title").first().text().trim(),
      description:
        $('head > meta[name="description"]').first().attr("content") ?? "",
      canonical: $('head > link[rel="canonical"]').first().attr("href") ?? "",
      alternates: alternatesOf($),
      jsonLd: $('script[type="application/ld+json"]')
        .map((_, s) => $(s).text())
        .get(),
    },
  };
}

function alternatesOf($) {
  return $('link[rel="alternate"][hreflang]')
    .map((_, l) => ({
      hreflang: $(l).attr("hreflang") ?? "",
      href: $(l).attr("href") ?? "",
    }))
    .get();
}

/** キーの順によらない JSON の文字列（JSON-LD の比較用） */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

/** JSON として読めれば canonicalJson、読めなければ null */
function parseLd(text) {
  try {
    return canonicalJson(JSON.parse(text));
  } catch {
    return null;
  }
}

/** 人の画面のリンク先を、同じ origin ならパス（＋クエリ）にそろえる。違う origin・解釈できないものはそのまま */
export function normalizeHref(href, origin) {
  try {
    const u = new URL(href, origin);
    if (u.origin !== new URL(origin).origin) return href;
    return `${u.pathname}${u.search}`;
  } catch {
    return href;
  }
}

// 「レースデータ更新: 10/12 08:42」のような、月日と時刻で終わる文字列
const STAMP_AT_END = /(\d{1,2})\/(\d{1,2}) (\d{2}):(\d{2})$/;
const stampMinutes = (mo, d, h, mi) =>
  Date.UTC(2000, Number(mo) - 1, Number(d), Number(h), Number(mi)) / 60_000;
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * 月日と時刻で終わる文字列（最終更新）を、同じ前置きで時刻の差が toleranceMin 分以内なら同じとみなす。
 * 材料の /api/races/today は CDN に地域ごとに5分残るので、ボットの関数（syd1）とブラウザが別の時点の材料を
 * 読むことがある（2026-10-12 の本番で 08:42 と 08:40）。前置きの文言が違えば、差によらず一致しない
 */
function stampMatches(botText, humanTextNormalized, toleranceMin) {
  const m = STAMP_AT_END.exec(botText);
  if (!m) return false;
  const prefix = normalizeText(botText.slice(0, m.index));
  const target = stampMinutes(m[1], m[2], m[3], m[4]);
  const re = new RegExp(
    `${escapeRegExp(prefix)}(\\d{1,2})\\/(\\d{1,2})(\\d{2}):(\\d{2})`,
    "g",
  );
  for (const h of humanTextNormalized.matchAll(re)) {
    if (
      Math.abs(stampMinutes(h[1], h[2], h[3], h[4]) - target) <= toleranceMin
    ) {
      return true;
    }
  }
  return false;
}

// 「2026年12月8日 22:42 データ更新」「Data updated 2026-12-8 22:42 JST」のような、年つきの日付と時刻を中に含む文字列
// （トップの説明の②データの行、home.aiIntro.updated）。時は2桁（formatUpdatedAtJstParts）
const YMD_STAMP = /(\d{4})(\D+)(\d{1,2})(\D+)(\d{1,2})(\D*?)(\d{2}):(\d{2})/;
const ymdMinutes = (y, mo, d, h, mi) =>
  Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi)) /
  60_000;

/**
 * 年つきの更新の行も、stampMatches と同じ決まりで見る: 時刻の前後と数字の間の文言がすべて同じで、時刻の差が
 * toleranceMin 分以内なら同じとみなす。この行の時刻も /api/races/today の scrapedAt（RPC の NOW()）で、
 * ボットとブラウザが CDN の別の時点の材料を読むと分がずれる（12/3〜12/8 の日中の照合が毎日これで落ちた）
 */
function ymdStampMatches(botText, humanTextNormalized, toleranceMin) {
  const m = YMD_STAMP.exec(botText);
  if (!m) return false;
  const lit = (s) => escapeRegExp(normalizeText(s));
  const before = lit(botText.slice(0, m.index));
  const after = lit(botText.slice(m.index + m[0].length));
  const re = new RegExp(
    `${before}(\\d{4})${lit(m[2])}(\\d{1,2})${lit(m[4])}(\\d{1,2})${lit(m[6])}(\\d{2}):(\\d{2})${after}`,
    "g",
  );
  const target = ymdMinutes(m[1], m[3], m[5], m[7], m[8]);
  for (const h of humanTextNormalized.matchAll(re)) {
    if (
      Math.abs(ymdMinutes(h[1], h[2], h[3], h[4], h[5]) - target) <=
      toleranceMin
    )
      return true;
  }
  return false;
}

/**
 * ボット側の文字列のうち、人の画面に無いものを返す（空配列なら合格）
 *
 * @param {ReturnType<typeof extractBotItems>} bot
 * @param {{text: string, hrefs: string[], head: {title: string, description: string, canonicals: string[],
 *   alternates?: {hreflang: string, href: string}[], jsonLd?: string[]}}} human
 *   人の画面を Playwright で描いた結果（body の innerText・a[href] の属性値・head。alternates・jsonLd は
 *   document 全体の link[rel=alternate][hreflang] と script[type="application/ld+json"] の中身）
 * @param {string} origin - 例 https://www.boat-ai.jp
 * @param {{stampToleranceMin?: number}} [options] - 最終更新の時刻の許容差（分）。既定 10（CDN の5分×2）
 * @returns {{kind: "text"|"href"|"title"|"description"|"canonical"|"hreflang"|"jsonld", value: string}[]}
 *   hreflang は「hreflang href」、jsonld はボット側の JSON-LD の中身（JSON として読めないものも無いものに出す）
 */
export function findMissing(
  bot,
  human,
  origin,
  { stampToleranceMin = 10 } = {},
) {
  return [
    ...missingTexts(bot, human, stampToleranceMin),
    ...missingHrefs(bot, human, origin),
    ...missingHeadBasics(bot, human),
    ...missingAlternates(bot, human),
    ...missingJsonLd(bot, human),
  ];
}

function missingTexts(bot, human, stampToleranceMin) {
  const missing = [];
  // 人の /today の件数の札は、結果が出ると間に「（うち確定N件）」が入る（DigestSection）。ボットは出さないので除いて比べる
  const humanText = normalizeText(human.text).replace(/（うち確定\d+件）/g, "");
  for (const t of bot.texts) {
    if (
      !humanText.includes(normalizeText(t)) &&
      !stampMatches(t, humanText, stampToleranceMin) &&
      !ymdStampMatches(t, humanText, stampToleranceMin)
    ) {
      missing.push({ kind: "text", value: t });
    }
  }
  return missing;
}

function missingHrefs(bot, human, origin) {
  const missing = [];
  const humanHrefs = new Set(
    (human.hrefs ?? []).map((h) => normalizeHref(h, origin)),
  );
  for (const h of bot.hrefs) {
    if (!humanHrefs.has(normalizeHref(h, origin))) {
      missing.push({ kind: "href", value: h });
    }
  }
  return missing;
}

function missingHeadBasics(bot, human) {
  const missing = [];
  if (bot.head.title !== (human.head?.title ?? "")) {
    missing.push({ kind: "title", value: bot.head.title });
  }
  if (bot.head.description !== (human.head?.description ?? "")) {
    missing.push({ kind: "description", value: bot.head.description });
  }
  if (!(human.head?.canonicals ?? []).includes(bot.head.canonical)) {
    missing.push({ kind: "canonical", value: bot.head.canonical });
  }
  return missing;
}

function missingAlternates(bot, human) {
  const missing = [];
  const pair = ({ hreflang, href }) => `${hreflang} ${href}`;
  const humanAlternates = new Set((human.head?.alternates ?? []).map(pair));
  for (const a of bot.head.alternates ?? []) {
    if (!humanAlternates.has(pair(a))) {
      missing.push({ kind: "hreflang", value: pair(a) });
    }
  }
  return missing;
}

function missingJsonLd(bot, human) {
  const missing = [];
  const humanLd = new Set(
    (human.head?.jsonLd ?? []).map(parseLd).filter((v) => v !== null),
  );
  for (const text of bot.head.jsonLd ?? []) {
    const ld = parseLd(text);
    if (ld === null || !humanLd.has(ld)) {
      missing.push({ kind: "jsonld", value: text });
    }
  }
  return missing;
}

/**
 * 応答の HTML が、SPA の外枠（index.html）かボット向けかを見分ける
 *
 * - "spa": <div id="root"> があり、<main> も h1・h2 も無い
 * - "bot": <main> の中に h1 か h2 がある（api/_lib/botPage.js の形）
 * - "page-html": #root の直下に data-raw-body があり、<main> が無い（api/_lib/pageHtml.js の本文入りの HTML）
 * - "unknown": どれでもない（エラーページ等）
 *
 * @param {string} html
 * @returns {"spa"|"bot"|"page-html"|"unknown"}
 */
export function classifyHtml(html) {
  const $ = cheerio.load(String(html ?? ""));
  if ($("main h1, main h2").length > 0) return "bot";
  if ($("#root > [data-raw-body]").length > 0 && $("main").length === 0) {
    return "page-html";
  }
  if ($("#root").length > 0 && $("main, h1, h2").length === 0) return "spa";
  return "unknown";
}

/**
 * /api/races/today の JSON から、開催中（中止でないレースが1つ以上ある）の会場を place_cd の順に n 個返す
 *
 * @param {unknown} json
 * @param {number} n
 * @returns {{code: number, name: string, firstRacePath: string}[]}
 */
export function pickOpenVenues(json, n) {
  const data = Array.isArray(json?.data) ? json.data : [];
  const pad2 = (v) => String(v).padStart(2, "0");
  return data
    .map((v) => {
      const races = (Array.isArray(v?.races) ? v.races : []).filter(
        (r) => r && !r.cancellationStatus,
      );
      const first = races[0];
      return first
        ? {
            code: Number(v.place_cd),
            name: String(v.place_name ?? ""),
            firstRacePath: `/race/${first.date}-${pad2(v.place_cd)}-${pad2(first.raceNo)}`,
          }
        : null;
    })
    .filter((v) => v && Number.isInteger(v.code) && v.code >= 1 && v.code <= 24)
    .sort((a, b) => a.code - b.code)
    .slice(0, n);
}

/**
 * 照合するページの一覧。/ と開催中の会場のほかに、言語版（BOA-848 第2段）の /{lang}/ と /{lang}/venue/{先頭の会場} を候補にし、
 * isRouted（ボット向け HTML へ振り分けているか）が真のものだけを照合する。配線する前の言語版は skipped に入る
 * （配線の PR が入れば、照合の側を変えずに照合するページに加わる）
 *
 * /today と、extraPaths（本日のレース詳細など、BOA-848 第2段）も同じく、振り分けているときだけ照合する
 *
 * @param {number[]} venueCodes - 開催中の会場コード（pickOpenVenues の順）
 * @param {{langs: string[], isRouted: (path: string) => boolean, extraPaths?: string[]}} options
 * @returns {{checked: string[], skipped: string[]}}
 */
export function parityPaths(venueCodes, { langs, isRouted, extraPaths = [] }) {
  const candidates = [
    "/",
    ...venueCodes.map((c) => `/venue/${c}`),
    "/today",
    ...extraPaths,
    ...langs.flatMap((lang) => [
      `/${lang}/`,
      ...(venueCodes.length > 0 ? [`/${lang}/venue/${venueCodes[0]}`] : []),
    ]),
  ];
  return {
    checked: candidates.filter((p) => isRouted(p)),
    skipped: candidates.filter((p) => !isRouted(p)),
  };
}

/** 中央値（空なら null） */
export function median(values) {
  const xs = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (xs.length === 0) return null;
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 === 1 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
}

/**
 * 配信物の /ai-snapshots/status.json（scripts/lib/snapshotStatus.js がビルド時に書く）を判定する。
 * ブログ等のスナップショット生成の失敗はビルドを止めないので、ここで見つけて Slack に流す（SEO 再点検 F5）。
 *
 * @param {number} httpStatus
 * @param {string} body
 * @returns {{ level: "ok"|"note"|"fail", message: string }}
 */
export function evaluateSnapshotStatus(httpStatus, body) {
  if (httpStatus === 404) {
    return {
      level: "note",
      message: "status.json がまだ無い（書き出す版がデプロイされる前）",
    };
  }
  if (httpStatus !== 200) {
    return { level: "fail", message: `status.json が HTTP ${httpStatus}` };
  }
  let status;
  try {
    status = JSON.parse(body);
  } catch {
    return {
      level: "fail",
      message:
        "status.json が無い、または JSON でない（SPA の外枠が返った等。書き出す版がデプロイされていないか、ビルドで書けなかった）",
    };
  }
  const blog = status?.blog;
  if (typeof status?.ok !== "boolean" || !blog) {
    return { level: "fail", message: "status.json の形が違う" };
  }
  // Preview の既定ではブログ等を作らない（planBlogSnapshots）。本番では起きない。ほかの組（図の PNG 等）の失敗は落とす
  if (blog.skipped) {
    const groups = failedSnapshotGroups(status);
    return {
      level: groups.length > 0 ? "fail" : "note",
      message: `ブログ・翻訳・一覧は作っていない（${blog.skipped}）${groups.length > 0 ? `。${groups.join("。")}` : ""}`,
    };
  }
  const extra = snapshotExtraCounts(status);
  if (status.ok) {
    return {
      level: "ok",
      message: `ブログ ${blog.succeeded}/${blog.total} 件${extra ? `（${extra}）` : ""}（${status.generatedAt} のビルド）`,
    };
  }
  return failedSnapshotResult(status, blog);
}

/** 翻訳記事・一覧（BOA-848 第2段）の件数。無ければ（足す前の版）出さない */
function snapshotExtraCounts(status) {
  const i18n =
    status.blogI18n && !("fatalError" in status.blogI18n)
      ? Object.entries(status.blogI18n)
          .map(([lang, e]) => `${lang} ${e.succeeded}/${e.total}`)
          .join("・")
      : "";
  const list = status.blogList
    ? `一覧 ${status.blogList.succeeded}/${status.blogList.total}`
    : "";
  return [i18n && `翻訳 ${i18n}`, list].filter(Boolean).join("、");
}

function failedSnapshotResult(status, blog) {
  const groups = failedSnapshotGroups(status);
  const groupText = groups.length > 0 ? `。${groups.join("。")}` : "";
  if (blog.fatalError) {
    return {
      level: "fail",
      message: `ブログの生成が途中で止まった（${status.generatedAt} のビルド）: ${blog.fatalError}${groupText}`,
    };
  }
  if ((blog.failedIds ?? []).length === 0 && groups.length > 0) {
    return {
      level: "fail",
      message: `ブログ ${blog.succeeded}/${blog.total} 件${groupText}（${status.generatedAt} のビルド）`,
    };
  }
  return {
    level: "fail",
    message: `ブログ ${blog.succeeded}/${blog.total} 件。失敗: ${(blog.failedIds ?? []).join(", ")}${groupText}（${status.generatedAt} のビルド）`,
  };
}
