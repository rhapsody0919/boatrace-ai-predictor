/**
 * ページのパスを渡すと、SSR にできない所をまとめて返す（入口は scripts/maintenance/ssr-check.js）。
 * ① TZ=UTC・window 無しの Node で描いて落ちる所 ② 条件の違う端末（jsdom）で hydrate した食い違い
 * ③ 読み込み中・見えない数字・描くたびに変わる値の焼き込み。読みは全部空で返す（本番に繋がない）。
 */
import { fork } from "node:child_process";
import { availableParallelism } from "node:os";
import path from "node:path";
import { createServer, createServerModuleRunner } from "vite";
import { JSDOM, VirtualConsole } from "jsdom";

const SHIM = path.resolve(import.meta.dirname, "ssrCheckJsx.js");
const DEFAULT_NOW = Date.parse("2027-01-02T12:00:00+09:00");
// ページを分けて並べる数の上限。1組は描画と hydrate の2プロセスで、CI の4コアに合わせる
const MAX_GROUPS = 4;
export const DEVICES = [
  { name: "スマホ375" },
  { name: "PC1440", width: 1440 },
  { name: "時計+3時間", skew: 3 * 3600e3 },
  { name: "時計+1日", skew: 24 * 3600e3 },
  { name: "TZ=米西海岸", tz: "America/Los_Angeles" },
  { name: "お気に入りあり", storage: { "boatai-user:favorites:v1": '{"racers":[],"venues":[12]}' } },
  { name: "暗い色+同意済み", dark: true, storage: { "ryujin-radar-theme": "dark", "boatai:cookie-consent": "accepted" } },
];

// envDir は無い場所にする（手元の .env を読まない）
const OPTIONS = { appType: "custom", envDir: "scripts/maintenance/no-env", logLevel: "silent", server: { middlewareMode: true, hmr: false, watch: null } };
// 2回目の描画: JSX を差し替え、lazyPage の端末の読みを外して、画面の中まで調べる
const collectPlugin = {
  name: "ssr-check-collect",
  enforce: "pre",
  resolveId(id, importer) {
    if (/^react\/jsx(-dev)?-runtime$/.test(id) && importer?.includes("/src/")) return SHIM;
    return /\/lazyPage(\.js)?$/.test(id) ? "\0ssr-check-lazy" : undefined;
  },
  load: (id) => (id === "\0ssr-check-lazy" ? 'import { lazy } from "react"; export const loadChunk = (l) => l(); export const lazyPage = (l) => lazy(l);' : undefined),
};
const collectServer = () => createServer({ ...OPTIONS, cacheDir: "node_modules/.vite-ssr-check", plugins: [collectPlugin] });

const RealDate = Date;
const setClock = (ms) => {
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [ms]));
    }
    static now() {
      return ms;
    }
  };
};
function prepare() {
  Object.assign(process.env, { VITE_SUPABASE_URL: "http://127.0.0.1:1", VITE_SUPABASE_ANON_KEY: "dummy" });
  globalThis.fetch = async (url) => new Response("[]", { status: String(url?.url ?? url).includes("/rest/") ? 200 : 404 });
}
const newRunner = (vite) => createServerModuleRunner(vite.environments.ssr, { hmr: false });
const firstLine = (error) => String(error?.message ?? error).split("\n")[0].slice(0, 160);
const locate = (error) => String(error?.stack ?? "").split("\n").filter((line) => !line.includes("node_modules")).map((line) => /\/(src\/[^\s():?]+)[^\s()]*?:(\d+):\d+/.exec(line)).find(Boolean)?.slice(1).join(":") ?? /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(error?.stack ?? "")?.[1] ?? null;
const framesOf = (stack) => [...String(stack ?? "").matchAll(/at (\w+) \([^)\n]*?\/(src\/[^:?)]+)/g)].slice(0, 3).map(([, name, file]) => `${name}(${file})`);
const uniqueBy = (list, key) => [...new Map(list.map((item) => [key(item), item])).values()];

async function render(vite, url) {
  const runner = newRunner(vite);
  const { createElement: h, StrictMode } = await import("react");
  const { prerender } = await import("react-dom/static");
  const router = await import("react-router-dom");
  const i18next = await import("react-i18next");
  globalThis.__ssrCheck = { failures: [], skip: new Set([...Object.values(router), ...Object.values(i18next)]) };
  const errors = new Map();
  let html = "";
  try {
    await runner.import("/src/i18n.js");
    const AppRouter = (await runner.import("/src/AppRouter.jsx")).default;
    const app = h(StrictMode, null, h(router.StaticRouter, { location: url }, h(AppRouter)));
    const { prelude } = await prerender(app, { onError: (e, info) => void errors.set(e, framesOf(info?.componentStack)), progressiveChunkSize: Infinity });
    html = await new Response(prelude).text();
  } catch (error) {
    if (!errors.has(error)) errors.set(error, []);
  }
  await runner.close();
  const list = [...globalThis.__ssrCheck.failures, ...[...errors].map(([error, frames]) => ({ error, component: frames[0] }))];
  return { html, failures: list.map(({ component, error }) => ({ component: component ?? "(部品の外)", at: locate(error), message: firstLine(error) })) };
}

/** visibility:hidden を付ける CSS のセレクタ（描画で読み込んだ CSS から） */
async function hiddenSelectors(vite) {
  const runner = newRunner(vite);
  const selectors = [];
  for (const id of [...vite.environments.ssr.moduleGraph.idToModuleMap.keys()].filter((key) => key.endsWith(".css"))) {
    const css = (await runner.import(`${id}?inline`)).default.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, list] of css.matchAll(/([^{}]+)\{[^{}]*visibility:\s*hidden[^{}]*\}/g)) selectors.push(...list.split(",").map((s) => s.trim()).filter((s) => !s.includes(":")));
  }
  await runner.close();
  return selectors;
}

// 子のプロセスで描く。サーバーの描画は react の context に値を残すことがあり、同じプロセスで hydrate すると偽の失敗になる
async function renderPages(urls, now) {
  prepare();
  const plain = await createServer(OPTIONS);
  let collect = null;
  const pages = [];
  for (const url of urls) {
    setClock(now);
    const first = await render(plain, url);
    let { html, failures } = first;
    let vite = plain;
    let hydratable = failures.length === 0;
    let lazyBypass = false;
    if (!hydratable) {
      collect ??= await collectServer();
      const all = await render(collect, url);
      failures = uniqueBy([...failures, ...all.failures], (f) => `${f.at} ${f.message}`);
      lazyBypass = hydratable = all.failures.length === 0 && all.html !== "";
      [html, vite] = [all.html, collect];
    }
    setClock(now + 33 * 3600e3 + 47 * 60e3);
    const later = (await render(vite, url)).html;
    pages.push({ url, html, later, failures, hydratable, lazyBypass, selectors: await hiddenSelectors(vite) });
  }
  await plain.close();
  await collect?.close();
  return pages;
}

/** このファイルを子のプロセスで動かし、message の仕事の結果を受け取る */
function inChild(mode, message, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = fork(import.meta.filename, [mode], { env, stdio: ["ignore", "ignore", "pipe", "ipc"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.once("message", ({ value, error }) => {
      if (error) reject(new Error(error));
      else resolve(value);
      child.kill();
    });
    child.once("exit", (code) => reject(new Error(`検査の子が終わった（${mode} ${code}）: ${stderr.slice(-2000)}`)));
    child.send(message);
  });
}
const JOBS = {
  "--render": ({ urls, now }) => renderPages(urls, now),
  "--check": ({ urls, options }) => checkGroup(urls, options),
};
const job = JOBS[process.argv[2]];
if (job && process.send) {
  process.once("message", async (message) => {
    console.log = console.info = console.warn = console.error = () => {};
    const answer = await job(message).then((value) => ({ value }), (error) => ({ error: String(error?.stack ?? error) }));
    process.send(answer);
  });
}

const GLOBALS = "document navigator localStorage sessionStorage location history Node Element HTMLElement MutationObserver Event CustomEvent getComputedStyle requestAnimationFrame cancelAnimationFrame matchMedia IntersectionObserver ResizeObserver scrollTo addEventListener removeEventListener dispatchEvent".split(" ");

function openWindow(url, device) {
  const { window } = new JSDOM("<!doctype html><head></head><body></body>", { url: `http://localhost${url}`, pretendToBeVisual: true, virtualConsole: new VirtualConsole() });
  const width = device.width ?? 375;
  window.innerWidth = width;
  window.matchMedia = (query) => {
    const min = /min-width:\s*(\d+)/.exec(query)?.[1];
    const max = /max-width:\s*(\d+)/.exec(query)?.[1];
    const inRange = Boolean(min || max) && width >= Number(min ?? 0) && width <= Number(max ?? 1e9);
    const matches = query.includes("prefers-color-scheme: dark") ? Boolean(device.dark) : inRange;
    return { matches, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} };
  };
  window.scrollTo = window.Element.prototype.scrollIntoView = () => {};
  window.document.elementsFromPoint = () => [];
  window.IntersectionObserver = window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  for (const [key, value] of Object.entries(device.storage ?? {})) window.localStorage.setItem(key, value);
  Object.defineProperty(globalThis, "window", { value: window, configurable: true });
  for (const key of GLOBALS) {
    const value = typeof window[key] === "function" && /^[a-z]/.test(key) ? window[key].bind(window) : window[key];
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  return window;
}

async function hydrate(vite, url, html, device) {
  const window = openWindow(url, device);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const runner = newRunner(vite);
  const React = await import("react");
  const h = React.createElement;
  const { hydrateRoot } = await import("react-dom/client");
  const { BrowserRouter } = await import("react-router-dom");
  const found = [];
  const note = (error, info) => {
    const diff = String(error?.message ?? "").split("hydration-mismatch").slice(1).join("").split("\n").filter((l) => /^\s*[+-]\s/.test(l)).slice(0, 4).map((l) => l.trim().slice(0, 120));
    found.push({ components: framesOf(info?.componentStack), at: locate(error), message: firstLine(error), diff });
  };
  const consoleError = console.error;
  console.error = (...args) => {
    if (/hydrated but some attributes/i.test(String(args[0]))) note(args.join(" "));
  };
  try {
    await runner.import("/src/i18n.js");
    const AppRouter = (await runner.import("/src/AppRouter.jsx")).default;
    // head へ上げる要素は描画の出力の頭に並ぶ。配る時と同じく #root の外へ出す
    const hoisted = html.match(/^(?:<(?:meta|link)\b[^>]*>|<title>[^<]*<\/title>)*/)[0];
    window.document.head.innerHTML = hoisted;
    window.document.body.innerHTML = `<div id="root">${html.slice(hoisted.length)}</div>`;
    const app = h(React.StrictMode, null, h(BrowserRouter, null, h(AppRouter)));
    let root;
    await React.act(async () => {
      root = hydrateRoot(window.document.getElementById("root"), app, { onRecoverableError: note, onCaughtError: note, onUncaughtError: note });
    });
    for (let i = 0; i < 12; i += 1) await React.act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    await React.act(async () => root.unmount());
  } catch (error) {
    for (const each of error?.errors ?? [error]) note(each); // act はまとめて投げる
  } finally {
    console.error = consoleError;
    await runner.close();
  }
  return found;
}

// 「読み込み中に…」「読み込み中の…」は更新情報などの本文の言い方で、仮の表示（「…を読み込み中...」）ではない
const LOADING_TEXT = /[^。\s]{0,20}読み込み中(?![にの])[^。\s]{0,10}/g;

export function bakedIn(html, later, selectors = []) {
  const { document } = new JSDOM(html).window;
  const found = [...new Set([...document.querySelectorAll('[class*="loading"], [class*="skeleton"]')].map((el) => el.getAttribute("class")))].map((detail) => ({ kind: "読み込み中の枠", detail }));
  for (const detail of new Set(document.body.textContent.match(LOADING_TEXT))) found.push({ kind: "読み込み中の字", detail });
  for (const selector of ['[style*="visibility:hidden"]', ...selectors]) {
    let hidden = [];
    try {
      hidden = [...document.querySelectorAll(selector)];
    } catch {
      continue; // jsdom が読めないセレクタ
    }
    const digits = hidden.map((el) => el.textContent.trim()).filter((text) => /\d/.test(text));
    if (digits.length) found.push({ kind: "見えない数字", detail: `${selector}: ${digits[0].slice(0, 60)}（${digits.length}か所）` });
  }
  const lines = (text) => text.replaceAll("<!-- -->", "").split(/(?=<)/);
  const other = new Set(lines(later));
  const changed = lines(html).filter((line) => !other.has(line));
  for (const line of changed.slice(0, 5)) found.push({ kind: `描くたびに変わる（時計・乱数、全${changed.length}か所）`, detail: line.slice(0, 120) });
  return found;
}

async function checkGroup(urls, { now = DEFAULT_NOW, devices = DEVICES } = {}) {
  const pages = await inChild("--render", { urls, now }, { ...process.env, TZ: "UTC" });
  prepare();
  const servers = {};
  const results = [];
  // 画面の部品のログで呼んだ側の出力が埋まらないようにする
  const { log, info, warn, error } = console;
  console.log = console.info = console.warn = console.error = () => {};
  for (const { later, selectors, ...page } of pages) {
    const mismatches = new Map();
    if (page.hydratable) {
      const server = (servers[page.lazyBypass] ??= await (page.lazyBypass ? collectServer() : createServer(OPTIONS)));
      for (const device of devices) {
        setClock(now + (device.skew ?? 0));
        process.env.TZ = device.tz ?? "Asia/Tokyo";
        for (const entry of await hydrate(server, page.url, page.html, device)) {
          const key = `${entry.components[0]} ${entry.message}`;
          mismatches.set(key, { ...entry, devices: uniqueBy([...(mismatches.get(key)?.devices ?? []), device.name], String) });
        }
      }
    }
    globalThis.Date = RealDate;
    results.push({ ...page, mismatches: [...mismatches.values()], baked: bakedIn(page.html, later, selectors) });
  }
  Object.assign(console, { log, info, warn, error });
  for (const server of Object.values(servers)) await server.close();
  return results;
}

/**
 * パスごとの { url, html, failures, hydratable, lazyBypass, mismatches, baked }。now はサーバーの時計。
 * hydrate は window と時計がプロセスに1つで、待ちの時間が大半なので、ページを組に分けて別のプロセスで並べる
 */
export async function checkPages(urls, options = {}) {
  const count = Math.min(MAX_GROUPS, availableParallelism(), Math.ceil(urls.length / 2));
  if (count <= 1) return checkGroup(urls, options);
  const groups = Array.from({ length: count }, (_, i) => urls.filter((_, j) => j % count === i));
  const done = (await Promise.all(groups.map((group) => inChild("--check", { urls: group, options })))).flat();
  return urls.map((url) => done.find((result) => result.url === url));
}
