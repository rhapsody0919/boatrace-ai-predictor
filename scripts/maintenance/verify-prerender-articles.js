#!/usr/bin/env node
/**
 * build の時の記事の HTML 化が、指定が無ければ dist を変えず、指定した記事は本文入りの HTML を書くことを守る
 *
 * 本物の SSR の束を一時の場所に作り、public の記事（図の無い1本・図のある1本）を描く。DB・.env は要らない
 * （supabase の URL はダミー。描画では取得が走らない）。
 * 使い方: node scripts/maintenance/verify-prerender-articles.js
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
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
const dir = await mkdtemp(path.join(os.tmpdir(), "verify-prerender-articles-"));
const shell = '<!doctype html><html><head><title>t</title></head><body><div id="root"></div></body></html>';
// 束は react 等を外に置くので、node_modules を辿れる repo の中に作る（git の対象外の dist-ssr）
const ssrDir = path.join("dist-ssr", "verify-prerender-articles");
try {
  await writeFile(path.join(dir, "index.html"), shell);
  check("指定は id の並びか all", prerenderIds(" a, b ,", []).join() === "a,b" && prerenderIds("all", ["x"]).join() === "x");

  const none = await prerenderArticles({ value: undefined, distDir: dir, ssrDir });
  check("指定が無ければ何も書かない（束も作らない）", none.written.length === 0 && readdirSync(dir).join() === "index.html", readdirSync(dir).join());

  const plain = posts.find((id) => !source(id).includes("<ryujin-chart") && /^## /m.test(source(id)));
  const chart = posts.find((id) => source(id).includes("<ryujin-chart"));
  const missing = "no-such-article";
  const done = await prerenderArticles({ value: `${plain},${chart},${missing}`, distDir: dir, ssrDir });
  check("1本の失敗で止めず、描けた記事は書く", done.written.join() === `${plain},${chart}` && done.failed.map((f) => f.id).join() === missing, JSON.stringify(done));
  for (const [label, id] of [["図の無い記事", plain], ["図のある記事", chart]]) {
    const file = path.join(dir, "blog", id, "index.html");
    const html = existsSync(file) ? readFileSync(file, "utf8") : "";
    check(`${label}: 本文と目次が入り、読み込み中の画面でない`, html.includes('class="blog-post-content"') && html.includes("toc-heading-0") && !html.includes("記事を読み込み中"), id);
    check(`${label}: 端末ごとの部品を焼き込まず、head は外枠のまま`, !html.includes("cookie-consent") && !html.includes("site-fb") && html.startsWith(shell.split("<body>")[0]), id);
  }
  check("図のある記事は図を描いた形で持つ", readFileSync(path.join(dir, "blog", chart, "index.html"), "utf8").includes("blog-chart"));
} finally {
  await rm(dir, { recursive: true, force: true });
  await rm(ssrDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
