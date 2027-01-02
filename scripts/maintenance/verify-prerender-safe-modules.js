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

const vite = await createServer({ appType: "custom", logLevel: "error", server: { middlewareMode: true, hmr: false, watch: null } });
try {
  const React = await import("react");
  const { renderToString } = await import("react-dom/server");
  // ここまで window・document・localStorage を置かない（サーバーと同じ）
  const i18n = (await vite.ssrLoadModule("/src/i18n.js")).default;
  check("i18n.js を document の無い所で読める", i18n.t("nav.predictions") !== "nav.predictions");
  const LocaleLoadError = (await vite.ssrLoadModule("/src/components/LocaleLoadError.jsx")).default;
  const { useTheme } = await vite.ssrLoadModule("/src/hooks/useTheme.js");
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
} finally {
  await vite.close();
}
process.exit(failed ? 1 : 0);
