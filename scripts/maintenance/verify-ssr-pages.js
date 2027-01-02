#!/usr/bin/env node
/**
 * サーバーで描けると決めたページが、Node で描けて、条件の違う端末で食い違わず、読み込み中や端末の今を HTML に焼き込まないことを守る
 *
 * ページを SSR に移したら下の表に足す（通らないページは足さない。調べ方は scripts/maintenance/ssr-check.js）。
 * DB・.env・録画は要らない（読みは空）。使い方: node scripts/maintenance/verify-ssr-pages.js
 */
import { bakedIn, checkPages } from "../lib/ssrCheck.js";

// 通るページの全部ではなく代表だけ（CI の時間を1分以内に保つ）
const SSR_PAGES = [
  "/privacy", "/terms", "/contact", "/about", "/faq", "/how-to-use", "/updates", "/profile",
  "/responsible-gambling", "/guide", "/en/guide", "/blog", "/en/venues", "/en/venues/suminoe",
];

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
};

// 道具が焼き込みを見つけること（表のページが通るのは、見ていないからではない）
const html = '<div class="page is-loading">読み込み中</div><b style="visibility:hidden">17%</b><span class="ghost">16%</span><p>18:15</p>';
const found = bakedIn(html, html.replace("18:15", "04:02"), [".ghost"]).map((b) => b.kind);
for (const kind of ["読み込み中の枠", "読み込み中の字", "見えない数字", "描くたびに変わる"])
  check(`焼き込みの「${kind}」を見つける`, found.some((k) => k.startsWith(kind)), found.join());
check("見えない数字は inline と CSS の両方を見る", found.filter((k) => k === "見えない数字").length === 2, found.join());
const prose = "<p>読み込み中に何度も押すと増える不具合と、読み込み中のまま止まる不具合を直した</p>";
check("本文の「読み込み中に」「読み込み中の」は仮の表示と数えない", bakedIn(prose, prose).length === 0, JSON.stringify(bakedIn(prose, prose)));

for (const page of await checkPages(SSR_PAGES)) {
  check(`${page.url} を Node で描ける`, page.failures.length === 0 && page.html.includes("<h1"), JSON.stringify(page.failures).slice(0, 300));
  check(`${page.url} は時計・TZ・幅・保存の違う端末で食い違わない`, page.hydratable && page.mismatches.length === 0, JSON.stringify(page.mismatches).slice(0, 300));
  check(`${page.url} は読み込み中・見えない数字・端末の今を焼き込まない`, page.baked.length === 0, JSON.stringify(page.baked).slice(0, 300));
}
process.exit(failed ? 1 : 0);
