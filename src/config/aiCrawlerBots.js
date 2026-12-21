// AIクローラー・SNSシェアボット向け静的スナップショット配信の対象ボット定義（ADR 0032）
// middleware.js（配信判定）とscripts/verification/verify-ai-snapshots.js（検証）の両方から読み込む

// Googlebot は入れない（JS を描画して人間と同じ画面を見るため。UA で出し分けない）。
// Google の取得器のうち入れるのは Google-GeminiNotebook だけ（BOA-899、ADR 0032 追記）。
// Google-InspectionTool・GoogleOther は Googlebot と同じ扱いで入れない。Google-Agent は利用者の代わりに
// ページを操作する Chrome 型の代理（Google の文書）で、取得して読むだけの GeminiNotebook と型が違う。
// 操作できる SPA のままにするため入れない。
// Google-Extended は robots.txt の印で、取得の UA には現れない（Google の文書）ので入れない
export const AI_CRAWLER_USER_AGENTS = [
  "GPTBot",
  "ClaudeBot",
  "PerplexityBot",
  "facebookexternalhit",
  "Twitterbot",
  // 検索の出典・ユーザーの質問時の取得に使う UA（docs/proposal/ai-agent-era-strategy.md Phase 0）。
  // ChatGPT 検索の出典に出るには OAI-SearchBot が要る（OpenAI の bots ドキュメント）
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "Perplexity-User",
  // Gemini Notebook の利用者が出典として渡した URL を取る（Google の user-triggered fetchers）
  "Google-GeminiNotebook",
  "bingbot",
  "Applebot",
  "DuckDuckBot",
  // Exa の検索クローラー（公式 https://crawler.exa.ai/ の UA は "ExaSearchBot/1.0"）。JS を動かして SPA を描き、
  // 1頁で約60本の /api を出して課金が増えたので、軽いページに回す（オーナー 2026-12-20。止めず出典の道は残す）。
  // 別物の Exalead "Exabot" には一致しない（大文字小文字を区別する部分一致）
  "ExaSearchBot",
  // Parallel の検索クローラー（公式 https://parallel.ai/parallel-web-systems-bots の UA は "...; compatible; ShapBot/0.1.0"）。
  // Exa と同じく JS を動かして SPA を描き /api を大量に出した（12/20 に 8.3万要求、12/21 も継続）。軽いページへ回す（オーナー 2026-12-21）
  "ShapBot",
  // Meta AI 検索のクローラー（Meta の文書の UA は "meta-webindexer/1.1"）。OGP の facebookexternalhit とは別物。
  // JS を動かして中継・predictions を読んだ（12/20 に 2.9万要求）。軽いページへ回す（オーナー 2026-12-21）
  "meta-webindexer",
];

// 断るクローラー（Supabase の枠越えの主因。JS を実行して頁を描き、1頁ごとに Supabase を大量に読む。
// オーナー 11/19「推奨通り」）。public/robots.txt で Disallow し、守らない物に備えて middleware.js が 403 を返す。
// 判定は大文字小文字を問わない部分一致。middleware の 403 は scripts/maintenance/verify-blocked-crawlers.js で固定
export const BLOCKED_CRAWLER_USER_AGENTS = [
  "Reflectionbot",
  "meta-externalagent",
  "Bytespider",
];

export function isBlockedCrawler(userAgent) {
  if (!userAgent) return false;
  const ua = userAgent.toLowerCase();
  return BLOCKED_CRAWLER_USER_AGENTS.some((name) => ua.includes(name.toLowerCase()));
}

// 日替わりページ（/ と /venue/1〜24）のボット向け HTML を出す UA（ADR 0089 決定1）。
// 今は AI_CRAWLER_USER_AGENTS と同じ。検索ボット（bingbot・Applebot・DuckDuckBot）だけ止めるときは、
// ここから外す（ブログ等のスナップショットには残る）
export const BOT_PAGE_USER_AGENTS = [...AI_CRAWLER_USER_AGENTS];

const includesAny = (userAgent, list) =>
  Boolean(userAgent) && list.some((ua) => userAgent.includes(ua));

export function isTargetBot(userAgent) {
  return includesAny(userAgent, AI_CRAWLER_USER_AGENTS);
}

// 人の URL と同じ 1〜24（0埋めなし）。api/_lib/botPage.js の VENUE_CODE と同じ範囲
const BOT_PAGE_VENUE_PATH = /^\/venue\/([1-9]|1\d|2[0-4])$/;

// レース詳細（BOA-848 第2段）。id は YYYY-MM-DD-VV-RR（会場 01〜24・レース 01〜12、src/utils/raceId.js と同じ）。
// 言語版（/en/ 等）も同じ。/race/{id}/assist（思考アシスト、ja 専用）は含めない
const BOT_PAGE_RACE_PATH =
  /^(?:\/(en|zh-TW|ko))?\/race\/((\d{4}-\d{2}-\d{2})-(?:0[1-9]|1\d|2[0-4])-(?:0[1-9]|1[0-2]))$/;

const jstDateOf = (nowMs) =>
  new Date(nowMs + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);

// 言語版を出す言語（BOA-848 第2段）。api/_lib/botPage.js の BOT_PAGE_PREFIXED_LANGS と同じ
// （middleware から読むので languages.js は import しない。一致は verify-middleware-routing.js で固定）
export const BOT_PAGE_PREFIXED_LANGS = ["en", "zh-TW", "ko"];
const BOT_PAGE_LANG_TOP_PATH = /^\/(en|zh-TW|ko)\/?$/;
const BOT_PAGE_LANG_VENUE_PATH = /^\/(en|zh-TW|ko)\/venue\/([1-9]|1\d|2[0-4])$/;

// / と /venue/1〜24（ADR 0089 決定2）と、その言語版 /{en|zh-TW|ko}/・/{lang}/venue/1〜24（BOA-848 第2段）。
// /venue/01・範囲外・ほかの言語・ほかのパスは null。言語版は言語ごとに rewrite 先を分ける（CDN のキーを言語で分ける）
// 本日（JST）のレース詳細とその言語版（BOA-848 第2段）。過去と未来のレース・/assist は null
// /today（BOA-848 第2段）は ?date= の無いときだけ。人の /today は ?date= の日を出すので、本日を返す関数とは中身が違う
function resolveBotPagePath(pathname, userAgent, search, nowMs) {
  if (!includesAny(userAgent, BOT_PAGE_USER_AGENTS)) return null;
  if (pathname === "/") return "/api/bot-page/top";
  if (pathname === "/today") {
    return new URLSearchParams(search ?? "").has("date")
      ? null
      : "/api/bot-page/today";
  }
  const venueMatch = pathname.match(BOT_PAGE_VENUE_PATH);
  if (venueMatch) return `/api/bot-page/venue/${venueMatch[1]}`;
  const langTop = pathname.match(BOT_PAGE_LANG_TOP_PATH);
  if (langTop) return `/api/bot-page/${langTop[1]}/top`;
  const langVenue = pathname.match(BOT_PAGE_LANG_VENUE_PATH);
  if (langVenue) return `/api/bot-page/${langVenue[1]}/venue/${langVenue[2]}`;
  const raceMatch = pathname.match(BOT_PAGE_RACE_PATH);
  // 過去・未来のレースは SPA のまま（関数は本日の id だけを出す。CDN のキーも本日分に限る）
  if (raceMatch && raceMatch[3] === jstDateOf(nowMs)) {
    const [, lang, id] = raceMatch;
    return lang
      ? `/api/bot-page/${lang}/race/${id}`
      : `/api/bot-page/race/${id}`;
  }
  return null;
}

// 選手ページ（/racer/:racerId、BOA-848）。登録番号は4桁（sitemap の選手 URL はすべて4桁）。
// 言語の接頭辞は付けない（選手ページは ja 専用）。スナップショットは sitemap に載る選手だけ作るので、
// 作っていない番号はファイルが無く、vercel.json の catch-all で SPA の外枠に戻る（ブログと同じ）
const RACER_PATH = /^\/racer\/(\d{4})$/;
// /{en|zh-TW|ko}/blog と /{lang}/blog/{id}（BOA-848 第2段）
const BLOG_LANG_PATH = /^\/(en|zh-TW|ko)\/blog(?:\/([^/]+))?$/;

// pathname + User-Agent（+ クエリ文字列）から、配信すべきスナップショット（または ADR 0089 の関数）の相対パスを返す（配らないときはnull）
// 返すパスにクエリ文字列は付けない（middleware は rewrite 先に元のクエリを持ち込まない）。search を見るのは /today の ?date= だけ
// ⚠️ ここに対象を足したら middleware.js の config.matcher にも同じパスを足すこと。
//    Vercel は matcher に一致したパスでしか middleware を起動しないため、片方だけでは配信されない
// search は /today の ?date= の判定、nowMs はレース詳細の「本日」の判定だけに使う（検証で時計を差し替える）
export function resolveSnapshotPath(
  pathname,
  userAgent,
  search = "",
  nowMs = Date.now(),
) {
  const botPagePath = resolveBotPagePath(pathname, userAgent, search, nowMs);
  if (botPagePath) return botPagePath;

  if (!isTargetBot(userAgent)) return null;

  if (pathname === "/winning-technique") {
    return "/ai-snapshots/winning-technique.html";
  }

  // /ai-prediction（AI予想の仕組みと成績、ja 専用）。ビルドの時に画面を描いた HTML（固定の節だけ。動く数字は後の PR で足すときに別に決める）
  if (pathname === "/ai-prediction") {
    return "/ai-snapshots/ai-prediction.html";
  }

  // /today は上の resolveBotPagePath で関数へ振り分ける（BOA-848 第2段）。?date= 付きは振り分けない（SPA のまま）。
  // ビルド時の /ai-snapshots/today.html（定義だけ）は戻すときのために残している
  if (pathname === "/today") return null;

  const racerMatch = pathname.match(RACER_PATH);
  if (racerMatch) {
    return `/ai-snapshots/racer/${racerMatch[1]}.html`;
  }

  const blogMatch = pathname.match(/^\/blog\/([^/]+)$/);
  if (blogMatch) {
    return `/ai-snapshots/blog/${blogMatch[1]}.html`;
  }

  // ブログ一覧と翻訳記事（BOA-848 第2段）。スナップショットは scripts/generate-ai-snapshots.js が作る。
  // 翻訳の無い記事はファイルが無く、vercel.json の catch-all で SPA の外枠に戻る（ja の記事と同じ）
  if (pathname === "/blog") return "/ai-snapshots/blog-list.html";
  const langBlog = pathname.match(BLOG_LANG_PATH);
  if (langBlog) {
    const [, lang, id] = langBlog;
    return id
      ? `/ai-snapshots/${lang}/blog/${id}.html`
      : `/ai-snapshots/${lang}/blog-list.html`;
  }

  return null;
}
