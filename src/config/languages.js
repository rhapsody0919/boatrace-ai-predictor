import { blogPostsEn } from "../data/blogPostsEn.js";
import { blogPostsZhTw } from "../data/blogPostsZhTw.js";
import { blogPostsKo } from "../data/blogPostsKo.js";

import { SUPPORTED_LANGUAGES, DEFAULT_LANGUAGE, parseLangFromPath, localizePath } from "../pure/localizePath.js";

export { SUPPORTED_LANGUAGES, DEFAULT_LANGUAGE, parseLangFromPath, localizePath };

// 言語設定の localStorage キー（LanguageSwitcher / AppRouter からも参照）
export const LANGUAGE_STORAGE_KEY = "boatai-language";

// 特定言語にのみ存在するパスと対応言語（ルーティング・hreflang で共用）
// 会場別ビジターガイドのko版は24会場全てのデータが揃ったため有効化済み（en/zh-TWと同じフルセット）
export const LANGUAGE_ONLY_PATHS = {
  "/venues": ["en", "zh-TW", "ko"],
  "/venues/region": ["en", "zh-TW", "ko"],
};

// /blog配下の記事翻訳データソース。新言語追加時はここに1行足すだけで良い
// （languages.js自体への他の変更は不要）
const BLOG_TRANSLATION_SOURCES = {
  en: blogPostsEn,
  "zh-TW": blogPostsZhTw,
  ko: blogPostsKo,
};

// 配下の一部パスだけが翻訳済みのケース（LANGUAGE_ONLY_PATHS/TRANSLATED_PATHSは
// 「配下丸ごと翻訳済み」前提のため表現できない）。ブログはfeatured記事の一部のみ、
// かつ記事ごとに提供言語が異なりうる（英語版は完了・zh-TW版は展開中、等）ため、
// 記事IDごとに動的に提供言語を算出する。
// 詳細: docs/adr/0005-blog-partial-translation-routing.md,
//       docs/adr/0008-blog-multilingual-partial-translation.md
export const PARTIALLY_TRANSLATED_PATHS = {
  "/blog": { listPage: true },
};

// 指定した記事IDが翻訳済みの言語コード一覧を返す
function blogLangsFor(id) {
  return Object.entries(BLOG_TRANSLATION_SOURCES)
    .filter(([, posts]) => posts.some((post) => post.id === id))
    .map(([lang]) => lang);
}

// basePathがPARTIALLY_TRANSLATED_PATHSのいずれかにマッチすれば { langs } を返す
// LANGUAGE_ONLY_PATHS同様、入れ子のprefixが登録され得るため最長一致を優先する（BOA-138の教訓）
function matchPartiallyTranslated(basePath) {
  const matches = Object.entries(PARTIALLY_TRANSLATED_PATHS).filter(
    ([prefix]) => basePath === prefix || basePath.startsWith(`${prefix}/`),
  );
  if (matches.length === 0) return null;

  const [prefix, config] = matches.reduce((longest, current) =>
    current[0].length > longest[0].length ? current : longest,
  );

  if (basePath === prefix) {
    if (!config.listPage) return null;
    // 一覧ページ自体は、1件でも翻訳記事がある言語なら提供する
    const langs = new Set(["ja"]);
    Object.entries(BLOG_TRANSLATION_SOURCES).forEach(([lang, posts]) => {
      if (posts.length > 0) langs.add(lang);
    });
    return { langs: [...langs] };
  }

  const rest = basePath.slice(prefix.length + 1);
  const langs = ["ja", ...blogLangsFor(rest)];
  return langs.length > 1 ? { langs } : null;
}

/**
 * コンテンツが実際に翻訳されているパス（プレフィックス一致）。
 *
 * ここに無いパスは ja 専用として扱い、/{lng}/... アクセスは ja 版へリダイレクト、
 * hreflang 非出力・言語スイッチャー無効化の対象になる。
 * 「lang=en を宣言しながら日本語コンテンツを配信する」状態は、ブラウザ自動翻訳の
 * 発動を妨げ、検索エンジンにも矛盾シグナルを送るため禁止（2026-08 i18n監査で決定）。
 *
 * 新ページ追加時は必ず「翻訳対象/ja専用/特定言語専用」を決めること
 * （プロジェクトCLAUDE.md「多言語化の3区分」参照）。翻訳対象にする場合は
 * 4言語のi18nキーを同PRで追加した上でここに登録する。
 */
export const TRANSLATED_PATHS = [
  "/",
  "/guide",
  "/venues",
  "/venue",
  "/race",
  "/winning-technique",
];

/**
 * TRANSLATED_PATHS の配下にあるが ja 専用のパス。思考アシスト（BOA-430）は /race 配下だが ja 専用
 * （hreflang・言語切り替えに出さず、言語付きの URL は ja 版へ移す）
 */
const JA_ONLY_UNDER_TRANSLATED = [/^\/race\/[^/]+\/assist\/?$/];

// pathがTRANSLATED_PATHSに直接該当する（配下丸ごと翻訳済み）かどうか
function isFullyTranslatedPath(basePath) {
  if (JA_ONLY_UNDER_TRANSLATED.some((re) => re.test(basePath))) return false;
  return TRANSLATED_PATHS.some(
    (p) => basePath === p || (p !== "/" && basePath.startsWith(`${p}/`)),
  );
}

// パス（言語プレフィックス除去済み）のコンテンツが翻訳済みかどうか
export function isPathTranslated(basePath) {
  if (isFullyTranslatedPath(basePath)) return true;
  return matchPartiallyTranslated(basePath) !== null;
}

// パス（言語プレフィックス除去済み）が提供されている言語の定義一覧を返す
// /venues と /venues/region のように入れ子のパスが登録され得るため、
// 最初にマッチしたエントリではなく最も長く一致するエントリを優先する（BOA-138で発見・修正）
export function getAvailableLanguages(basePath) {
  const fullyTranslated = isFullyTranslatedPath(basePath);
  // matchPartiallyTranslatedは記事ごとの動的スキャンを伴うため、
  // fullyTranslatedがtrueの場合は呼ばずに済ませる（不要な二重計算を避ける）
  const partial = fullyTranslated ? null : matchPartiallyTranslated(basePath);

  // 未翻訳パスは ja のみ提供（hreflang非出力・言語スイッチャー無効化に波及する）
  if (!fullyTranslated && !partial) {
    return SUPPORTED_LANGUAGES.filter(({ code }) => code === DEFAULT_LANGUAGE);
  }

  if (partial) {
    return SUPPORTED_LANGUAGES.filter(({ code }) =>
      partial.langs.includes(code),
    );
  }

  const matches = Object.entries(LANGUAGE_ONLY_PATHS).filter(
    ([p]) => basePath === p || basePath.startsWith(`${p}/`),
  );
  if (matches.length === 0) return SUPPORTED_LANGUAGES;
  const [, codes] = matches.reduce((longest, current) =>
    current[0].length > longest[0].length ? current : longest,
  );
  return SUPPORTED_LANGUAGES.filter(({ code }) => codes.includes(code));
}

const DEFAULT_LANGUAGE_DEF = SUPPORTED_LANGUAGES.find(
  (l) => l.code === DEFAULT_LANGUAGE,
);

// 言語コードから定義を取得（未対応コードはデフォルト言語の定義を返す）
export function getLanguage(code) {
  return (
    SUPPORTED_LANGUAGES.find((l) => l.code === code) ?? DEFAULT_LANGUAGE_DEF
  );
}

/**
 * ページは出すが検索に出さない言語版（BOA-1701、docs/adr/0107-noindex-localized-race-pages.md）。
 * 言語の接頭を外したパスで照らす。「/」で終わる物は前方一致、終わらない物はそのパスかその配下（/guidelines は当てない）。
 * ja（既定の言語）には当てない。
 * /race/ に加え、会場（/venue/・/venues）・ガイド・ブログも外す（オーナー 2026-12-09。言語版どうしが Google に束ねられ、需要もほぼ無い）
 * 応答のヘッダ（vercel.json の X-Robots-Tag）・sitemap・hreflang はこの表に従う（verify-search-index-policy.js が照合）
 */
export const NOINDEX_LOCALIZED_PREFIXES = [
  "/race/",
  "/venue/",
  "/venues",
  "/guide",
  "/blog",
];

const matchesNoindexPrefix = (basePath, prefix) =>
  prefix.endsWith("/")
    ? basePath.startsWith(prefix)
    : basePath === prefix || basePath.startsWith(`${prefix}/`);

/**
 * その言語版を検索に出すか（純粋）。ja は常に出す。他言語は NOINDEX_LOCALIZED_PREFIXES の配下なら出さない
 *
 * @param {string} basePath - 言語プレフィックスを除いたパス
 * @param {string} lang - 言語コード
 * @returns {boolean}
 */
export function isSearchIndexed(basePath, lang) {
  if (lang === DEFAULT_LANGUAGE) return true;
  return !NOINDEX_LOCALIZED_PREFIXES.some((prefix) =>
    matchesNoindexPrefix(basePath, prefix),
  );
}

/**
 * ページの言語版の組（hreflang）。検索に出す言語版だけで組み、1言語しか無いページは空配列。デフォルト言語の版があれば x-default も足す。
 * 画面の HreflangTags・sitemap・ボット向け HTML（ADR 0089）が同じ値を出すよう、ここで1回だけ組む
 *
 * @param {string} basePath - 言語プレフィックスを除いたパス
 * @param {string} siteUrl - 例 https://www.boat-ai.jp
 * @returns {{hreflang: string, href: string}[]}
 */
export function getHreflangAlternates(basePath, siteUrl) {
  // 検索に出さない言語版は組に入れない（/race/<id> は ja だけになり空配列）
  const languages = getAvailableLanguages(basePath).filter(({ code }) =>
    isSearchIndexed(basePath, code),
  );
  if (languages.length < 2) return [];
  const urlFor = (code) => `${siteUrl}${localizePath(basePath, code)}`;
  return [
    ...languages.map(({ code, hreflang }) => ({
      hreflang,
      href: urlFor(code),
    })),
    ...(languages.some(({ code }) => code === DEFAULT_LANGUAGE)
      ? [{ hreflang: "x-default", href: urlFor(DEFAULT_LANGUAGE) }]
      : []),
  ];
}
