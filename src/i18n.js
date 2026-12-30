import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";

import { trackLanguage } from "./utils/analytics";
import {
  SUPPORTED_LANGUAGES,
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  parseLangFromPath,
} from "./config/languages";
import ja from "./locales/ja/common.json";
import { loadChunk } from "./components/lazyPage.js";
import { setLocaleError, setLocaleLoader } from "./components/withLocale.js";
import { CHUNK_RELOAD_KEY } from "./pure/chunkReload.js";
import { racerAllPeriodLabel } from "./pure/racerHistoryWindow.js";
import { RACE_PAGE_FROM } from "./utils/analogySimilarDisplay.js";

// 訳の {{recordSince}}: 当サイトの走から出す集計（730日の窓）の初日（2025/12/3 の形）。直書きにすると窓が記録の始まりを越えた日から誤りになる
const recordSince = racerAllPeriodLabel({ recordFrom: RACE_PAGE_FROM, now: new Date() }).tag.replace("〜", "");

// ja の訳だけを束に入れ、ほかの言語は使う時に取る（言語追加 = config/languages.js への追記 + locales/{lng}/common.json の作成のみ）
const localeLoaders = import.meta.glob(["./locales/*/common.json", "!./locales/ja/common.json"], { import: "default" });
const localePath = (lng) => `./locales/${lng}/common.json`;
for (const { code } of SUPPORTED_LANGUAGES) {
  if (code === DEFAULT_LANGUAGE || localeLoaders[localePath(code)]) continue;
  // 設定ミスは開発中に即検知させる。本番では白画面を避け ja フォールバックに任せる
  const message = `翻訳ファイルがありません: src/locales/${code}/common.json`;
  if (import.meta.env.DEV) throw new Error(message);
  console.error(message);
}
const resources = { [DEFAULT_LANGUAGE]: { common: ja } };

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    // 未翻訳キー・未対応言語はデフォルト言語（日本語）にフォールバック。
    // 中国語系ロケール（zh-HK / zh-MO / zh 等）は繁体字 zh-TW に寄せる
    // （香港・マカオはターゲット層。簡体字ユーザーにも日本語より繁体字の方が読める）
    fallbackLng: {
      zh: ["zh-TW", DEFAULT_LANGUAGE],
      default: [DEFAULT_LANGUAGE],
    },
    defaultNS: "common",
    ns: ["common"],
    supportedLngs: SUPPORTED_LANGUAGES.map((l) => l.code),
    detection: {
      // localStorageの明示的な選択のみを見る。navigatorでのブラウザ言語自動判定は
      // 使わない（トップページ「/」は言語プレフィックス無しの日本語カノニカルURLだが、
      // navigator検出があると初回訪問時（localStorage未設定）にブラウザ言語で
      // レンダリング内容が変わってしまい、Googlebotが英語ブラウザ相当でクロールした
      // 場合に「/」の索引結果が英語タイトルになる実害が発生した。
      // localStorage未設定時はfallbackLng（ja）に委ねることで、
      // 「/」は常に日本語を返す決定的な挙動にする。
      // 非日本語ユーザーへの言語提案はLanguageSwitcher（明示操作）に一本化する
      order: ["localStorage"],
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: ["localStorage"],
    },
    interpolation: {
      // ReactはXSS対策済みのためエスケープ不要
      escapeValue: false,
      defaultVariables: { recordSince },
    },
    react: {
      useSuspense: false,
    },
  });

// スクリーンリーダーの読み上げ言語・SEOのため <html lang> を言語切替に同期
// GA4 の言語別分析のためユーザープロパティも送信
i18n.on("languageChanged", () => {
  const lng = i18n.resolvedLanguage || DEFAULT_LANGUAGE;
  document.documentElement.lang = lng;
  trackLanguage(lng);
});
// 初期化時点の言語も反映（languageChanged は初期化前のリスナー登録時のみ発火するため）
document.documentElement.lang = i18n.resolvedLanguage || DEFAULT_LANGUAGE;
trackLanguage(i18n.resolvedLanguage || DEFAULT_LANGUAGE);

const hasLocale = (lng) => i18n.hasResourceBundle(lng, "common");

// 訳が揃ってから run（言語の切り替え）を呼ぶ。i18next に任せると、取得に失敗しても lang だけ切り替わる。
// 揃っていれば同期で呼ぶ。失敗したら呼ばず、言語を変えない（塊の読み直しは loadChunk）。
// 失敗の一言は、最後に頼んだ言語の時だけ出す（選び直した後に前の失敗を出さない）
let lastRequested = null;

// 取る途中で画面が読み直されると catch に来ないので、頼んだ言語を1回分だけ残し、読み直しの後に一言を出す。
// sessionStorage が使えない端末では一言を出せないだけなので、例外は捨てる
const PENDING_KEY = "boatai-locale-pending";
const rememberPending = (lng) => {
  try {
    if (lng) window.sessionStorage.setItem(PENDING_KEY, JSON.stringify({ lng, at: Date.now() }));
    else window.sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // 上の注釈のとおり
  }
};
const takeFailedByReload = () => {
  try {
    const pending = JSON.parse(window.sessionStorage.getItem(PENDING_KEY));
    window.sessionStorage.removeItem(PENDING_KEY);
    const reloadedAt = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY));
    return pending && reloadedAt >= pending.at ? pending.lng : null;
  } catch {
    return null;
  }
};
const loadThen = (lng, run) => {
  lastRequested = lng;
  setLocaleError(null);
  if (hasLocale(lng)) return run();
  const load = localeLoaders[localePath(lng)];
  if (!load) return console.error(`翻訳ファイルがありません: ${lng}`);
  rememberPending(lng);
  return loadChunk(load)
    .then((messages) => {
      rememberPending(null);
      i18n.addResourceBundle(lng, "common", messages);
      return run();
    })
    .catch((error) => {
      console.error(`訳の読み込みに失敗しました: ${lng}`, error);
      rememberPending(null);
      if (lastRequested === lng) setLocaleError(lng);
    });
};
setLocaleLoader(loadThen);
// 直に開いた言語は起動でもう一度取るので、ここでは別の言語を選んでいた時だけ
const failedByReload =
  typeof window === "undefined" ? null : takeFailedByReload();
if (failedByReload && failedByReload !== parseLangFromPath(window.location.pathname).lng)
  setLocaleError(failedByReload);

// 起動の時に待つのは URL の接頭辞の言語だけ。ja なら null（待たずに描く）。
// 訳が返らなくても画面を出すための上限（目安・根拠なし）
const URL_LOCALE_TIMEOUT_MS = 5000;
export const prepareUrlLocale = (pathname) => {
  const { lng } = parseLangFromPath(pathname);
  if (lng === DEFAULT_LANGUAGE) return null;
  return Promise.race([
    loadThen(lng, () => i18n.changeLanguage(lng)),
    new Promise((resolve) => setTimeout(resolve, URL_LOCALE_TIMEOUT_MS)),
  ]);
};

export default i18n;
