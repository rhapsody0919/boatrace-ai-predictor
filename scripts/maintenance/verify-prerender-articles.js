#!/usr/bin/env node
/**
 * build の時の記事の HTML 化が、指定が無ければ dist を変えず、指定した記事は本文入りの HTML を書くことを守る
 *
 * 本物の SSR の束を dist-ssr の下に作り、public の記事（図の無い1本・図のある1本）を描く。DB・.env は要らない
 * （supabase の URL はダミー。描画では取得が走らない）。
 * 使い方: node scripts/maintenance/verify-prerender-articles.js
 */
import { readdirSync, readFileSync } from "node:fs";
import { prerenderArticles, prerenderIds } from "../aiSnapshots/prerenderArticles.js";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
};
process.env.VITE_SUPABASE_URL = "http://127.0.0.1:1";
process.env.VITE_SUPABASE_ANON_KEY = "dummy";

const posts = readdirSync("public/blog").filter((f) => /^[a-z0-9-]+\.md$/.test(f)).map((f) => f.slice(0, -3)).filter((id) => !/-(en|ko|zh|zh-tw)$/i.test(id));
const source = (id) => readFileSync(`public/blog/${id}.md`, "utf8");
// 束は react 等を外に置くので、node_modules を辿れる repo の中に作る（git の対象外の dist-ssr。作るたびに中は空になる）
const ssrDir = "dist-ssr/verify-prerender-articles";
// 書く代わりに受け取る。外枠は本物の index.html
const pages = new Map();
const base = { distDir: ".", ssrDir, savePage: async (_dist, id, page) => pages.set(id, page) };
check("指定は id の並びか all", prerenderIds(" a, b ,", []).join() === "a,b" && prerenderIds("all", ["x"]).join() === "x");

const none = await prerenderArticles({ ...base, value: undefined });
check("指定が無ければ何も書かない", none.written.length === 0 && pages.size === 0);

const plain = posts.find((id) => !source(id).includes("<ryujin-chart") && /^## /m.test(source(id)));
const chart = posts.find((id) => source(id).includes("<ryujin-chart"));
const missing = "no-such-article";
const done = await prerenderArticles({ ...base, value: `${plain},${chart},${missing}` });
check("1本の失敗で止めず、描けた記事は書く", done.written.join() === `${plain},${chart}` && done.failed.map((f) => f.id).join() === missing && pages.size === 2, JSON.stringify(done));
for (const [label, id] of [["図の無い記事", plain], ["図のある記事", chart]]) {
  const html = pages.get(id) ?? "";
  check(`${label}: 本文と目次が入り、読み込み中の画面でない`, html.includes('class="blog-post-content"') && html.includes("toc-heading-0") && !html.includes("記事を読み込み中"), id);
  check(`${label}: 端末ごとの部品を焼き込まない`, !html.includes('class="cookie-consent') && !html.includes('class="site-fb'), id);
}
check("図のある記事は図を描いた形で持つ", pages.get(chart)?.includes("blog-chart") === true);
process.exit(failed ? 1 : 0);
