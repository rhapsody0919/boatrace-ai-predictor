#!/usr/bin/env node
/**
 * SSR の HTML と今の生の HTML の比べが、無い title・description・canonical・h1・リンク・文を落とさず出し、ある物を出さないことを守る
 *
 * DB・.env・録画は要らない。使い方: node scripts/maintenance/verify-ssr-check-raw.js
 */
import { createRecordedData, missingFrom } from "../lib/ssrCheckRaw.js";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
};

const raw = `<title>会場</title><meta name="description" content="説明"><link rel="canonical" href="https://www.boat-ai.jp/venue/12">
<body><h1>住之江</h1><a href="https://www.boat-ai.jp/today">今日</a><p>締切 15:27</p><script>"数えない"</script></body>`;
const kinds = (ssr) => missingFrom(raw, ssr).map((m) => m.kind).join();
check("全部そろっていれば何も出さない（空白の違いとサイトの origin は問わない）", kinds(raw.replace("締切 15:27", "締切<b>15:27</b>").replace("https://www.boat-ai.jp/today", "/today")) === "", kinds(raw));
check("空の HTML には6種類とも無いと出す", kinds("<body></body>") === "title,description,canonical,h1,リンク,文", kinds("<body></body>"));

const data = await createRecordedData(null);
await data.fetch("/rest/v1/venues?select=*");
check("録画に無い読みは空で返して数える", data.misses.has("/rest/v1/venues"), [...data.misses].join());
process.exit(failed ? 1 : 0);
