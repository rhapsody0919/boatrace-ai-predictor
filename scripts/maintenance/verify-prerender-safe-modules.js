#!/usr/bin/env node
/**
 * i18n の初期化・訳の失敗の一言・テーマの hook が、window の無い Node で描けて、その HTML を hydrate しても食い違わないことを守る
 *
 * 記事を build の時に HTML にする下準備（どれも起動やヘッダが読むので、読めないと1本も描けない）。
 * vite の SSR の読み込み（import.meta.glob を解く）で本物の src を読む。DB・.env は要らない。
 * 使い方: node scripts/maintenance/verify-prerender-safe-modules.js
 */
import { createServer } from "vite";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
};

process.env.VITE_SUPABASE_URL = "http://127.0.0.1:1";
process.env.VITE_SUPABASE_ANON_KEY = "dummy";
// envDir は無い場所にする（手元の .env を読まない）
const vite = await createServer({ appType: "custom", envDir: "scripts/maintenance/no-env", logLevel: "error", server: { middlewareMode: true, hmr: false, watch: null } });
try {
  const React = await import("react");
  const { renderToString } = await import("react-dom/server");
  // パスは src/ から書く（どの製品のファイルを守る verify かを guard-weakening が読む）
  const load = (path) => vite.ssrLoadModule(`/${path}`);
  // ここまで window・document・localStorage を置かない（サーバーと同じ）
  const i18n = (await load("src/i18n.js")).default;
  check("i18n.js を document の無い所で読める", i18n.t("nav.predictions") !== "nav.predictions");
  const LocaleLoadError = (await load("src/components/LocaleLoadError.jsx")).default;
  const { useTheme } = await load("src/hooks/useTheme.js");
  const Theme = () => React.createElement("i", null, String(useTheme()[0]));
  const app = React.createElement(React.Fragment, null, React.createElement(LocaleLoadError, { pathname: "/" }), React.createElement(Theme));
  const html = renderToString(app);
  check("訳の失敗の一言とテーマの hook を Node で描ける", html === "<i>null</i>", html);

  // 端末では暗い見た目を選んで保存している。同じ HTML を hydrate する
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM(`<!doctype html><div id="root">${html}</div>`, { url: "http://localhost/" });
  window.localStorage.setItem("ryujin-radar-theme", "dark");
  for (const key of ["window", "document", "navigator", "localStorage", "sessionStorage"])
    Object.defineProperty(globalThis, key, { value: key === "window" ? window : window[key], configurable: true });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { hydrateRoot } = await import("react-dom/client");
  const errors = [];
  const root = window.document.getElementById("root");
  await React.act(async () => {
    hydrateRoot(root, app, { onRecoverableError: (error) => errors.push(error.message) });
  });
  check("保存した値がある端末で hydrate しても食い違わない", errors.length === 0, errors.join(" / "));
  check("hydrate の後は保存した値を読む", root.textContent === "dark", root.textContent);

  // hydrate の後に訳の取得が失敗したら、その言語の一言を出し、閉じると消える
  const { setLocaleError } = await load("src/components/withLocale.js");
  const alert = () => root.querySelector('[role="alert"]');
  await React.act(async () => setLocaleError("en"));
  check("訳の失敗の後は、その言語の一言と再試行を出す", alert()?.lang === "en" && alert().textContent.includes("Retry"), root.innerHTML);
  await React.act(async () => alert()?.querySelector('[aria-label="Close"]')?.click());
  check("閉じると一言が消える", alert() === null, root.innerHTML);
} finally {
  await vite.close();
}
process.exit(failed ? 1 : 0);
