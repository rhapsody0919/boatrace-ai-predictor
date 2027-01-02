/** /api/page-html/venue/{1〜24}（配線しない。会場コードはパスの末尾。docs/design/raw-html-body/design.md §12.2）。中身は api/_lib/pageHtml.js */
import { createPageHtmlHandler } from "../../_lib/pageHtml.js";

export const config = { maxDuration: 15 };

const respond = createPageHtmlHandler("venue");

// SSR の束（docs/adr/0126）がこの関数に入って読めるかを、本番で先に確かめる。1つのインスタンスで1回だけ、
// 応答を返した後に読み、有無と ms だけをログに出す。失敗しても応答は変わらない。描画に使い始めたら消す
// 束は build の生成物で lint の時には無いので、パスは実行の時に組む（関数への同梱は vercel.json の includeFiles）
const loadBundle = () => import(new URL("../../../ssr/dist/venue.mjs", import.meta.url).href);

export function createBundleProbe({ load = loadBundle, log = (line) => console.log(line) } = {}) {
  let done = false;
  return async () => {
    if (done) return;
    done = true;
    const startedAt = Date.now();
    try {
      const bundle = await load();
      log(JSON.stringify({ venue_ssr_bundle: typeof bundle.render === "function" ? "loaded" : "no_render", ms: Date.now() - startedAt }));
    } catch (error) {
      log(JSON.stringify({ venue_ssr_bundle: "failed", code: error?.code ?? error?.name ?? "unknown", ms: Date.now() - startedAt }));
    }
  };
}

const probe = createBundleProbe();

export default async function handler(req, res) {
  await respond(req, res);
  await probe();
}
