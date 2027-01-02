// 会場ページをサーバーで描く束の入口（docs/adr/0126）。`vite build --ssr` で dist-ssr/venue.mjs にし、会場の関数だけが読む。
// いまは画面をそのまま描くだけ（データの種は無いので、中身は読み込み中の枠）。関数の返す物には使っていない
import { StrictMode } from "react";
import { prerender } from "react-dom/static";
import { StaticRouter } from "react-router-dom";
import "../i18n";
import AppRouter from "../AppRouter.jsx";

/** パス（/venue/12）の画面を HTML の字にする */
export async function render(url) {
  const { prelude } = await prerender(
    <StrictMode>
      <StaticRouter location={url}>
        <AppRouter />
      </StaticRouter>
    </StrictMode>,
    { progressiveChunkSize: Infinity },
  );
  return new Response(prelude).text();
}
